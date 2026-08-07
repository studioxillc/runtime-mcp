import { Worker } from 'worker_threads';
import { Request, Response } from 'express';

// Keeps track of active SSE connections
export class SseProxyTransport {
  private activeConnections: Map<string, Response> = new Map();

  /**
   * Handle incoming SSE connection
   */
  handleSse(sessionId: string, worker: Worker, req: Request, res: Response) {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    // Send the initial endpoint for POST messages
    const host = req.get('host') || 'localhost:3000';
    const protocol = req.protocol || 'http';
    const absoluteUrl = `${protocol}://${host}/mcp/${req.params.package_name}/message?sessionId=${sessionId}`;
    res.write(`event: endpoint\ndata: ${absoluteUrl}\n\n`);

    this.activeConnections.set(sessionId, res);

    // Setup stdout parsing
    let buffer = Buffer.alloc(0);
    const onData = (chunk: Buffer) => {
      buffer = Buffer.concat([buffer, chunk]);
      
      while (true) {
        const headerEnd = buffer.indexOf('\r\n\r\n');
        if (headerEnd === -1) break;

        const headerStr = buffer.slice(0, headerEnd).toString('utf-8');
        const match = headerStr.match(/Content-Length:\s*(\d+)/i);
        if (!match) {
          // Bad framing, maybe just drop or wait? Actually we should clear it if it's junk
          buffer = buffer.slice(headerEnd + 4);
          continue;
        }

        const contentLength = parseInt(match[1], 10);
        if (buffer.length < headerEnd + 4 + contentLength) {
          break; // Not enough data yet
        }

        const payload = buffer.slice(headerEnd + 4, headerEnd + 4 + contentLength);
        buffer = buffer.slice(headerEnd + 4 + contentLength);

        // Forward this JSON RPC payload to the SSE client
        res.write(`event: message\ndata: ${payload.toString('utf-8')}\n\n`);
      }
    };

    worker.stdout.on('data', onData);
    
    // Also proxy stderr to client or console
    const onErrData = (chunk: Buffer) => {
      console.log(`[Worker stderr]`, chunk.toString());
    };
    worker.stderr.on('data', onErrData);

    req.on('close', () => {
      this.activeConnections.delete(sessionId);
      worker.stdout.off('data', onData);
      worker.stderr.off('data', onErrData);
    });
  }

  /**
   * Handle incoming POST messages
   */
  async handleMessage(worker: Worker, req: Request, res: Response) {
    if (!req.body) {
      res.status(400).send('Missing body');
      return;
    }

    // Body could be a JSON object if parsed by express.json()
    let payload = '';
    if (typeof req.body === 'object') {
      payload = JSON.stringify(req.body);
    } else {
      payload = req.body.toString();
    }

    const byteLen = Buffer.byteLength(payload, 'utf-8');
    const framedMessage = `Content-Length: ${byteLen}\r\n\r\n${payload}`;
    
    worker.stdin.write(framedMessage);
    res.status(202).send('Accepted');
  }
}

export const sseProxy = new SseProxyTransport();

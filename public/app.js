document.addEventListener('DOMContentLoaded', () => {
  const form = document.getElementById('register-form');
  const serverGrid = document.getElementById('server-grid');
  const emptyState = document.getElementById('empty-state');
  const refreshBtn = document.getElementById('refresh-btn');

  // Load servers on init
  loadServers();

  refreshBtn.addEventListener('click', loadServers);

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    
    const id = document.getElementById('id').value.trim();
    const packageName = document.getElementById('packageName').value.trim();
    const envStr = document.getElementById('env').value.trim();
    const argsStr = document.getElementById('args').value.trim();

    const btn = form.querySelector('button[type="submit"]');
    btn.disabled = true;
    const btnText = btn.querySelector('.btn-text');
    btnText.textContent = 'Registering...';

    try {
      let env = undefined;
      if (envStr) {
        try {
          env = JSON.parse(envStr);
        } catch (err) {
          throw new Error('Environment variables must be valid JSON');
        }
      }

      let args = undefined;
      if (argsStr) {
        args = argsStr.split(',').map(a => a.trim()).filter(a => a.length > 0);
      }

      const payload = { id, packageName, env, args };

      const res = await fetch('/api/registry', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload)
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Failed to register');
      }

      showNotification('Successfully registered ' + id);
      form.reset();
      loadServers();
    } catch (err) {
      showNotification(err.message, true);
    } finally {
      btn.disabled = false;
      btnText.textContent = 'Register Package';
    }
  });

  async function loadServers() {
    try {
      const res = await fetch('/api/registry');
      if (!res.ok) throw new Error('Failed to fetch servers');
      const servers = await res.json();
      
      renderServers(servers);
    } catch (err) {
      showNotification('Could not load servers', true);
    }
  }

  function renderServers(servers) {
    serverGrid.innerHTML = '';
    
    if (servers.length === 0) {
      emptyState.classList.remove('hidden');
      return;
    }
    
    emptyState.classList.add('hidden');
    
    servers.forEach(server => {
      const el = document.createElement('div');
      el.className = 'server-item';
      
      let metaHtml = '';
      if (server.env && Object.keys(server.env).length > 0) {
        metaHtml += `<div>Env: ${Object.keys(server.env).length} keys</div>`;
      }
      if (server.args && server.args.length > 0) {
        metaHtml += `<div>Args: ${server.args.join(' ')}</div>`;
      }

      el.innerHTML = `
        <div class="server-header">
          <div class="server-id">
            <div class="status-dot"></div>
            ${escapeHtml(server.id)}
          </div>
          <button class="btn btn-danger" onclick="unregister('${escapeHtml(server.id)}')">Remove</button>
        </div>
        <div class="server-package">${escapeHtml(server.packageName)}</div>
        ${metaHtml ? `<div class="server-meta">${metaHtml}</div>` : ''}
      `;
      serverGrid.appendChild(el);
    });
  }

  window.unregister = async function(id) {
    if (!confirm('Are you sure you want to remove ' + id + '?')) return;
    
    try {
      const res = await fetch('/api/registry/' + encodeURIComponent(id), {
        method: 'DELETE'
      });
      
      if (!res.ok) throw new Error('Failed to unregister');
      
      showNotification('Removed ' + id);
      loadServers();
    } catch (err) {
      showNotification(err.message, true);
    }
  };

  // Utility to prevent XSS
  function escapeHtml(unsafe) {
    return (unsafe || '').toString()
         .replace(/&/g, "&amp;")
         .replace(/</g, "&lt;")
         .replace(/>/g, "&gt;")
         .replace(/"/g, "&quot;")
         .replace(/'/g, "&#039;");
  }

  // Toast notifications
  function showNotification(msg, isError = false) {
    let notif = document.getElementById('notification');
    if (!notif) {
      notif = document.createElement('div');
      notif.id = 'notification';
      notif.className = 'notification';
      document.body.appendChild(notif);
    }
    
    notif.textContent = msg;
    notif.className = 'notification' + (isError ? ' error' : '');
    
    // Trigger animation
    setTimeout(() => {
      notif.classList.add('show');
    }, 10);
    
    // Hide after 3s
    setTimeout(() => {
      notif.classList.remove('show');
    }, 3000);
  }
});

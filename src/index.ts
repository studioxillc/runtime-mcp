export const main = () => {
  console.log('MCP Registry Backend starting...');
};

if (process.argv[1] === new URL(import.meta.url).pathname) {
  main();
}

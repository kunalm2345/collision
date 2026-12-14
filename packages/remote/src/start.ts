import { createRemote } from './server.js';

const port = Number(process.env.PORT ?? 8788);
const origin = process.env.COLLISION_ORIGIN ? new URL(process.env.COLLISION_ORIGIN) : undefined;
if (origin && (origin.protocol !== 'https:' || origin.href !== origin.origin + '/')) {
  throw new Error('Set COLLISION_ORIGIN to the HTTPS origin of the MCP service.');
}
const host = '127.0.0.1';
createRemote(origin).listen(port, host, () => {
  console.log('Collision MCP listening at ' + (origin?.origin ?? 'http://' + host + ':' + port) + '/mcp');
});

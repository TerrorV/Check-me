import { connect, createServer, type AddressInfo, type Socket } from 'node:net';
import { test as base, type Browser, type BrowserContext, type BrowserContextOptions } from '@playwright/test';

// CM-108: really offline. While a page reloads, Chromium lets a request through now and then although `setOffline(true)`
// is set, and `context.route()` does not see every request then either (measured, see offline.e2e.ts). So these browsers
// reach the server through a proxy of their own, and offline means that it closes every connection. Every test that loads
// a page while offline uses this; Playwright's `setOffline` alone is good enough where none is loaded.

interface Connection {
  /** Ends every connection and takes no new ones, or takes them again. */
  readonly cut: (isCut: boolean) => void;
  readonly close: () => void;
  readonly address: string;
}

/** A SOCKS5 proxy (RFC 1928): it passes bytes on, whatever the browser or `context.request` sends. */
async function openConnection(): Promise<Connection> {
  let isCut = false;
  const sockets = new Set<Socket>();
  const endAll = (): void => sockets.forEach((socket) => socket.destroy());

  const proxy = createServer((client) => {
    if (isCut) {
      client.destroy();
      return;
    }
    sockets.add(client);
    client.on('close', () => sockets.delete(client));
    client.on('error', () => client.destroy());
    // The client waits for each answer, so each of its two messages comes on its own.
    client.once('data', () => {
      client.write(Uint8Array.of(5, 0)); // no password
      client.once('data', (wish) => {
        const isName = wish[3] === 3; // else four bytes of an IPv4 address
        const host = isName ? wish.toString('latin1', 5, 5 + wish[4]) : wish.subarray(4, 8).join('.');
        const server = connect(wish.readUInt16BE(isName ? 5 + wish[4] : 8), host, () => {
          client.write(Uint8Array.of(5, 0, 0, 1, 0, 0, 0, 0, 0, 0)); // connected
          client.pipe(server).pipe(client);
        });
        server.on('error', () => client.destroy());
        server.on('close', () => client.destroy());
        client.on('close', () => server.destroy());
      });
    });
  });
  await new Promise<void>((resolve, reject) => {
    proxy.once('error', reject);
    proxy.listen(0, '127.0.0.1', resolve);
  });
  return {
    cut: (value) => {
      isCut = value;
      if (isCut) {
        endAll();
      }
    },
    close: () => {
      proxy.close();
      endAll();
    },
    address: `socks5://127.0.0.1:${(proxy.address() as AddressInfo).port}`,
  };
}

const connections = new WeakMap<BrowserContext, Connection>();

/** `browser.newContext()`, with a connection that `setOffline` can cut. */
export async function newContext(browser: Browser, options: BrowserContextOptions = {}): Promise<BrowserContext> {
  const connection = await openConnection();
  const context = await browser.newContext({ ...options, proxy: { server: connection.address } });
  connections.set(context, connection);
  context.on('close', () => connection.close());
  return context;
}

/** Cuts the connection of a context made by `newContext`, and tells its pages so; or the other way round. */
export async function setOffline(context: BrowserContext, isOffline: boolean): Promise<void> {
  const connection = connections.get(context);
  if (connection === undefined) {
    throw new Error('Only a context made by newContext() of offline.ts can be taken offline');
  }
  // The pages learn of it last, so that what they send on "online" gets through.
  connection.cut(isOffline);
  await context.setOffline(isOffline);
}

/** The `test` of Playwright, whose `page` and `context` can be taken offline with `setOffline`. */
export const test = base.extend({
  context: async ({ browser }, run) => {
    const context = await newContext(browser);
    await run(context);
    await context.close();
  },
});

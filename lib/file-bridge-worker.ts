// The office computer's browser answering another branch, apart from the page (lib/file-bridge.ts): a page in the
// background has its timers slowed to once a minute, this worker does not.
import { browserStore, ROOT_KEYS, type RootKey, type Roots } from './file-room';
import { bridgeLoop, type BridgeConn } from './file-bridge';

let loop: ReturnType<typeof bridgeLoop> | null = null;
self.onmessage = (e: MessageEvent<{ type: 'start'; conn: BridgeConn; roots: Roots } | { type: 'stop' }>) => {
  loop?.stop(); loop = null;
  if (e.data.type !== 'start') return;
  const roots = e.data.roots, has = (k: RootKey) => !!roots[k];
  loop = bridgeLoop(e.data.conn, browserStore(roots), has, s => self.postMessage(s));
  if (ROOT_KEYS.some(has)) loop.start();
};

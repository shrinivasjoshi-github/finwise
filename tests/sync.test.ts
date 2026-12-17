import { describe, expect, it } from 'vitest';
import initSqlJs from 'sql.js';
import { MemoryFileStore, enc, dec } from '../src/core/files';
import { MemoryKV, MemoryRemote, SyncedFileStore, KEY_PATH } from '../src/core/sync';
import { BudgetStore } from '../src/core/store';
import { createKeyCheck, decryptBytes, encryptBytes, isEncrypted, openKeyCheck } from '../src/core/crypto';

async function device(remote?: MemoryRemote) {
  const local = new MemoryFileStore();
  const s = new SyncedFileStore(local, new MemoryKV());
  s.pushDelay = 60_000; // tests call sync() themselves
  s.currentYear = () => 2026;
  await s.init();
  if (remote) await s.connect(remote);
  return { s, local };
}

describe('Google Drive sync', () => {
  it('works offline without any remote', async () => {
    const { s, local } = await device();
    await s.write('budgets/a/main.sqlite', enc('one'));
    expect(dec((await local.read('budgets/a/main.sqlite'))!)).toBe('one');
    expect(s.status).toBe('off');
    expect(s.pending).toBe(0);
  });

  it('uploads what was already on the device when first connected', async () => {
    const remote = new MemoryRemote();
    const { s } = await device();
    await s.write('budgets/a/main.sqlite', enc('mine'));
    expect(await s.connect(remote)).toBe('synced');
    expect(dec(remote.get('budgets/a/main.sqlite')!.data)).toBe('mine');
  });

  it('queues changes and uploads them on sync', async () => {
    const remote = new MemoryRemote();
    const { s } = await device(remote);
    await s.write('budgets/a/budget.json', enc('{}'));
    expect(s.pending).toBe(1);
    expect(await s.sync()).toBe('synced');
    expect(remote.get('budgets/a/budget.json')).toBeTruthy();
    expect(s.pending).toBe(0);
  });

  it('a new computer gets current files at once and older years only when opened', async () => {
    const remote = new MemoryRemote();
    const a = await device(remote);
    await a.s.write('budgets/a/budget.json', enc('{"id":"a"}'));
    await a.s.write('budgets/a/years/2026.sqlite', enc('y2026'));
    await a.s.write('budgets/a/years/2023.sqlite', enc('y2023'));
    await a.s.write('backups/a/daily/2026-01-01.zip', enc('zip'));
    await a.s.sync();

    const b = await device(remote);
    expect(await b.local.read('budgets/a/budget.json')).toBeTruthy();
    expect(await b.local.read('budgets/a/years/2026.sqlite')).toBeTruthy();
    expect(await b.local.read('budgets/a/years/2023.sqlite')).toBeNull();
    expect(await b.s.list('budgets/a/years')).toEqual(['2023.sqlite', '2026.sqlite']);
    expect(dec((await b.s.read('budgets/a/years/2023.sqlite'))!)).toBe('y2023');
    expect(await b.local.read('budgets/a/years/2023.sqlite')).toBeTruthy();
    expect(await b.s.list('backups/a/daily')).toEqual(['2026-01-01.zip']);
  });

  it('takes changes made on another computer and reports them', async () => {
    const remote = new MemoryRemote();
    const a = await device(remote);
    await a.s.write('budgets/a/main.sqlite', enc('v1'));
    await a.s.sync();
    remote.touch('budgets/a/main.sqlite', enc('v2 from laptop'));
    let changed: string[] = [];
    a.s.onRemoteChange = (p) => (changed = p);
    await a.s.sync();
    expect(dec((await a.local.read('budgets/a/main.sqlite'))!)).toBe('v2 from laptop');
    expect(changed).toEqual(['budgets/a/main.sqlite']);
  });

  it('flags a conflict when both computers changed the same file, and resolves either way', async () => {
    const remote = new MemoryRemote();
    const a = await device(remote);
    await a.s.write('budgets/a/main.sqlite', enc('v1'));
    await a.s.sync();
    remote.touch('budgets/a/main.sqlite', enc('laptop'));
    await a.s.write('budgets/a/main.sqlite', enc('desktop'));
    expect(await a.s.sync()).toBe('conflict');
    expect(a.s.conflicts).toEqual(['budgets/a/main.sqlite']);
    expect(dec(remote.get('budgets/a/main.sqlite')!.data)).toBe('laptop'); // nothing overwritten

    await a.s.resolve('local');
    expect(dec(remote.get('budgets/a/main.sqlite')!.data)).toBe('desktop');

    remote.touch('budgets/a/main.sqlite', enc('laptop again'));
    await a.s.write('budgets/a/main.sqlite', enc('desktop again'));
    await a.s.sync();
    await a.s.resolve('remote');
    expect(dec((await a.local.read('budgets/a/main.sqlite'))!)).toBe('laptop again');
    expect(a.s.status).toBe('synced');
  });

  it('identical copies on both sides are not a conflict', async () => {
    const remote = new MemoryRemote();
    remote.touch('budgets/a/main.sqlite', enc('same'));
    const { s } = await device();
    await s.write('budgets/a/main.sqlite', enc('same'));
    expect(await s.connect(remote)).toBe('synced');
  });

  it('a Drive version bump without a content change is not a conflict', async () => {
    const remote = new MemoryRemote();
    const { s } = await device(remote);
    await s.write('budgets/a/main.sqlite', enc('v1'));
    await s.sync();
    remote.get('budgets/a/main.sqlite')!.version++; // Drive moved the number only
    await s.write('budgets/a/main.sqlite', enc('v2'));
    expect(await s.sync()).toBe('synced');
    expect(dec(remote.get('budgets/a/main.sqlite')!.data)).toBe('v2');
  });

  it('an edit made while uploading is uploaded too', async () => {
    const remote = new MemoryRemote();
    const { s } = await device(remote);
    await s.write('budgets/a/main.sqlite', enc('v1'));
    const up = remote.upload.bind(remote);
    let once = true;
    remote.upload = async (p, d, o) => {
      if (once) { once = false; await s.write(p, enc('v2')); } // user types during the upload
      return up(p, d, o);
    };
    await s.sync();
    expect(s.pending).toBe(1);
    await s.sync();
    expect(dec(remote.get('budgets/a/main.sqlite')!.data)).toBe('v2');
    expect(s.pending).toBe(0);
  });

  it('removing files removes them from Drive too (old daily backups)', async () => {
    const remote = new MemoryRemote();
    const { s } = await device(remote);
    await s.write('backups/a/daily/1.zip', enc('x'));
    await s.sync();
    await s.remove('backups/a/daily/1.zip');
    await s.sync();
    expect(remote.get('backups/a/daily/1.zip')).toBeUndefined();
  });

  it('keeps working offline and uploads when the connection is back', async () => {
    const remote = new MemoryRemote();
    const { s } = await device(remote);
    remote.offline = true;
    await s.write('budgets/a/main.sqlite', enc('offline edit'));
    expect(await s.sync()).toBe('offline');
    expect(s.pending).toBe(1);
    remote.offline = false;
    expect(await s.sync()).toBe('synced');
    expect(dec(remote.get('budgets/a/main.sqlite')!.data)).toBe('offline edit');
  });

  it('password protection: Drive only holds encrypted data and another computer must unlock', async () => {
    const remote = new MemoryRemote();
    const a = await device(remote);
    await a.s.write('budgets/a/main.sqlite', enc('secret numbers'));
    await a.s.sync();
    await a.s.enableEncryption('correct horse');
    const f = remote.get('budgets/a/main.sqlite')!;
    expect(f.encrypted).toBe(true);
    expect(isEncrypted(f.data)).toBe(true);
    expect(dec(f.data)).not.toContain('secret');
    expect(remote.get(KEY_PATH)).toBeTruthy();

    const b = await device();
    expect(await b.s.connect(remote)).toBe('locked');
    expect(await b.local.read('budgets/a/main.sqlite')).toBeNull();
    await expect(b.s.unlock('wrong')).rejects.toThrow('Wrong password');
    expect(await b.s.unlock('correct horse')).toBe('synced');
    expect(dec((await b.local.read('budgets/a/main.sqlite'))!)).toBe('secret numbers');

    await b.s.disableEncryption();
    expect(remote.get(KEY_PATH)).toBeUndefined();
    expect(dec(remote.get('budgets/a/main.sqlite')!.data)).toBe('secret numbers');
  });

  it('a whole budget round-trips through Drive to a second computer', async () => {
    const SQL = await initSqlJs();
    const remote = new MemoryRemote();
    const a = await device(remote);
    const store = await BudgetStore.create(SQL, a.s, 'Family', { today: () => '2026-03-10' });
    const acc = store.addAccount({ name: 'Bank', type: 'Savings', opening: 100000, openingDate: '2026-01-01' });
    store.addTransaction({ accountId: acc.id, date: '2026-03-01', amount: -2500, payee: 'Shop', categoryId: store.categories[0].id });
    await store.flush();
    await a.s.sync();

    const b = await device(remote);
    const list = await BudgetStore.listBudgets(b.s);
    expect(list.map((x) => x.name)).toEqual(['Family']);
    const copy = await BudgetStore.open(SQL, b.s, list[0].id, { today: () => '2026-03-10' });
    expect(copy.tx.get(2026)!.length).toBe(1);
  });
});

describe('encryption helpers', () => {
  it('round-trips and rejects a wrong password', async () => {
    const { check, key } = await createKeyCheck('pw');
    const data = enc('hello');
    expect(dec(await decryptBytes(key, await encryptBytes(key, data)))).toBe('hello');
    await expect(openKeyCheck(check, 'nope')).rejects.toThrow('Wrong password');
    await openKeyCheck(check, 'pw');
  });
});

import { get, set, del } from 'idb-keyval';
import type { DocMeta, DocPages } from './types';

const LIST = 'docs';

export async function listDocs(): Promise<DocMeta[]> {
  const docs = ((await get(LIST)) as DocMeta[] | undefined) ?? [];
  return docs.sort((a, b) => b.openedAt - a.openedAt);
}

export async function saveDoc(meta: DocMeta, pages: DocPages, source?: Blob) {
  await set(`pages:${meta.id}`, pages);
  if (source) await set(`src:${meta.id}`, source);
  await upsertMeta(meta);
}

export async function upsertMeta(meta: DocMeta) {
  const docs = ((await get(LIST)) as DocMeta[] | undefined) ?? [];
  const i = docs.findIndex((d) => d.id === meta.id);
  if (i >= 0) docs[i] = meta;
  else docs.push(meta);
  await set(LIST, docs);
}

export async function loadPages(id: string): Promise<DocPages | undefined> {
  return get(`pages:${id}`);
}

export async function loadSource(id: string): Promise<Blob | undefined> {
  return get(`src:${id}`);
}

export async function deleteDoc(id: string) {
  const docs = ((await get(LIST)) as DocMeta[] | undefined) ?? [];
  await set(LIST, docs.filter((d) => d.id !== id));
  await del(`pages:${id}`);
  await del(`src:${id}`);
}

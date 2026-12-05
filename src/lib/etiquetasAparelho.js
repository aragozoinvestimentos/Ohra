// Etiquetas recortadas guardadas SÓ neste aparelho (IndexedDB) pra reimprimir sem subir
// o PDF de novo (Expedição, 05/12/2026). A etiqueta tem nome e endereço do cliente — por
// isso nunca vai pro banco. Some junto com a linha do banco (pedido enviado ou 7 dias) e,
// por garantia, qualquer uma com mais de 7 dias é apagada ao abrir a tela.
const BANCO = "margem-real-expedicao";
const LOJA = "etiquetas";
const DIAS = 7;

function abrir() {
  return new Promise((ok, erro) => {
    if (typeof indexedDB === "undefined") return erro(new Error("sem IndexedDB"));
    const r = indexedDB.open(BANCO, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(LOJA);
    r.onsuccess = () => ok(r.result);
    r.onerror = () => erro(r.error);
  });
}
async function comLoja(modo, fazer) {
  const db = await abrir();
  try {
    return await new Promise((ok, erro) => {
      const tx = db.transaction(LOJA, modo);
      const res = fazer(tx.objectStore(LOJA));
      tx.oncomplete = () => ok(res?.result ?? res);
      tx.onerror = () => erro(tx.error);
    });
  } finally {
    db.close();
  }
}
const chave = (lojaId, pedido) => `${lojaId}|${pedido}`;

export async function guardarNoAparelho(lojaId, lista) {
  try {
    const em = Date.now();
    await comLoja("readwrite", (s) => {
      for (const x of lista) s.put({ bytes: x.bytes, em }, chave(lojaId, x.pedido));
    });
    return true;
  } catch {
    return false;
  }
}

/** → Map pedido → bytes (só os que estão neste aparelho). */
export async function lerDoAparelho(lojaId, pedidos) {
  const m = new Map();
  try {
    const db = await abrir();
    await new Promise((ok) => {
      const tx = db.transaction(LOJA, "readonly");
      const s = tx.objectStore(LOJA);
      for (const p of pedidos) {
        const r = s.get(chave(lojaId, p));
        r.onsuccess = () => r.result?.bytes && m.set(p, r.result.bytes);
      }
      tx.oncomplete = ok;
      tx.onerror = ok;
    });
    db.close();
  } catch {
    // sem armazenamento: reimprimir pede o PDF de novo
  }
  return m;
}

export async function apagarDoAparelho(lojaId, pedidos) {
  try {
    await comLoja("readwrite", (s) => {
      for (const p of pedidos) s.delete(chave(lojaId, p));
    });
  } catch {
    // nada
  }
}

/** Apaga tudo com mais de 7 dias (qualquer loja). */
export async function limparAparelho() {
  try {
    const limite = Date.now() - DIAS * 864e5;
    const db = await abrir();
    await new Promise((ok) => {
      const tx = db.transaction(LOJA, "readwrite");
      const r = tx.objectStore(LOJA).openCursor();
      r.onsuccess = () => {
        const c = r.result;
        if (!c) return;
        if (!(c.value?.em >= limite)) c.delete();
        c.continue();
      };
      tx.oncomplete = ok;
      tx.onerror = ok;
    });
    db.close();
  } catch {
    // nada
  }
}

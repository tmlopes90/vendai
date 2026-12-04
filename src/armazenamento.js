// Armazenamento das fotos dos produtos.
// O núcleo só conhece put/get/delete. Aqui ficam os adaptadores:
//  - R2 (binding FOTOS): o recomendado no Cloudflare.
//  - KV (binding FOTOS_KV): alternativa grátis que não exige ativar o R2.
// No servidor próprio, basta outro adaptador com a mesma interface (disco, MinIO/S3...).

export function armazenamentoCloudflare(env) {
  if (env.FOTOS && typeof env.FOTOS.put === 'function' && typeof env.FOTOS.head === 'function') {
    const b = env.FOTOS;
    return {
      tipo: 'r2',
      put: (chave, bytes, contentType) => b.put(chave, bytes, { httpMetadata: { contentType } }),
      async get(chave) {
        const o = await b.get(chave);
        return o ? { body: o.body, contentType: o.httpMetadata?.contentType || 'image/webp' } : null;
      },
      delete: (chave) => b.delete(chave),
    };
  }
  if (env.FOTOS_KV && typeof env.FOTOS_KV.getWithMetadata === 'function') {
    const kv = env.FOTOS_KV;
    return {
      tipo: 'kv',
      put: (chave, bytes, contentType) => kv.put(chave, bytes, { metadata: { contentType } }),
      async get(chave) {
        const { value, metadata } = await kv.getWithMetadata(chave, { type: 'arrayBuffer' });
        return value ? { body: value, contentType: metadata?.contentType || 'image/webp' } : null;
      },
      delete: (chave) => kv.delete(chave),
    };
  }
  return null;
}

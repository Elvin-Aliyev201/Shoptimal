// One-shot script: reindex every active product into Elasticsearch.
// Run inside the catalog-service container:
//   tsx scripts/reindex.ts
import { prisma } from '@shoptimal/db-postgres';
import { ensureIndex, indexProduct } from '../src/lib/es.js';

async function main() {
  await ensureIndex();
  const ids = await prisma.product.findMany({ select: { id: true } });
  console.log(`reindexing ${ids.length} products…`);
  for (let i = 0; i < ids.length; i++) {
    await indexProduct(ids[i].id);
    if ((i + 1) % 25 === 0) console.log(`  ${i + 1}/${ids.length}`);
  }
  console.log('done');
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());

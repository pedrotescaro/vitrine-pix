/**
 * Seed: produtos de exemplo da vitrine.
 *
 * Usa `upsert` por `slug`, então rodar várias vezes não duplica nada (idempotente).
 * Isso permite que o container rode o seed a cada subida sem medo.
 *
 * Em desenvolvimento: `npm run db:seed`. No Docker: compilado para dist/prisma/seed.js
 * e executado pelo docker/entrypoint.sh.
 */
import { existsSync } from "node:fs";
import { createPrismaClient } from "../src/lib/prisma.js";

/**
 * Preços em centavos, entre R$ 1,00 e R$ 10.000,00 (data-model.md, Product.priceCents).
 * Imagens em src/public/img/products (WebP de 1200 px, servidas pelo próprio app).
 */
const products = [
  {
    slug: "ebook-node-do-zero",
    imageUrl: "/img/products/ebook-node-do-zero.webp",
    title: "E-book Node.js do Zero",
    description:
      "Guia prático de 120 páginas para criar sua primeira API com Node.js e Express: rotas, middlewares, validação e boas práticas de projeto.",
    priceCents: 3990,
  },
  {
    slug: "curso-postgresql-essencial",
    imageUrl: "/img/products/curso-postgresql-essencial.webp",
    title: "Curso PostgreSQL Essencial",
    description:
      "Seis aulas curtas em vídeo sobre modelagem, consultas, índices e transações no PostgreSQL, com exercícios para praticar.",
    priceCents: 9700,
  },
  {
    slug: "template-landing-page",
    imageUrl: "/img/products/template-landing-page.webp",
    title: "Template de Landing Page",
    description:
      "Landing page responsiva em HTML e CSS puro, pronta para vender um produto digital. Inclui seções de benefícios, depoimentos e FAQ.",
    priceCents: 2900,
  },
  {
    slug: "kit-planilhas-freelancer",
    imageUrl: "/img/products/kit-planilhas-freelancer.webp",
    title: "Kit de Planilhas para Freelancer",
    description:
      "Planilhas de precificação, controle de projetos e fluxo de caixa para quem trabalha por conta própria.",
    priceCents: 1990,
  },
];

async function main() {
  if (existsSync(".env")) {
    process.loadEnvFile(".env");
  }
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("DATABASE_URL não definido. Confira o .env (modelo em .env.example).");
  }

  const prisma = createPrismaClient(databaseUrl);
  try {
    for (const product of products) {
      await prisma.product.upsert({
        where: { slug: product.slug },
        update: {
          title: product.title,
          description: product.description,
          priceCents: product.priceCents,
          imageUrl: product.imageUrl,
        },
        create: product,
      });
    }
    process.stdout.write(`seed: ${products.length} produtos prontos\n`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`seed falhou: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
});

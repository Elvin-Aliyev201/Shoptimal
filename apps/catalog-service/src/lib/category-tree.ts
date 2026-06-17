import { prisma, type Category, type Attribute } from '@shoptimal/db-postgres';

export interface InheritedAttribute {
  attribute: Attribute;
  isRequired: boolean;
  isFilterable: boolean;
  isVariationAxis: boolean;
  displayOrder: number;
  /** null if defined directly on this category */
  inheritedFrom: { id: string; name: string } | null;
}

/** Walk parents until root. Returns categories from this → root order. */
export async function walkAncestors(categoryId: string): Promise<Category[]> {
  const chain: Category[] = [];
  let currentId: string | null = categoryId;
  // hard cap to prevent infinite loop if data corrupt
  for (let i = 0; i < 32 && currentId; i++) {
    const cat: Category | null = await prisma.category.findUnique({ where: { id: currentId } });
    if (!cat) break;
    chain.push(cat);
    currentId = cat.parentId;
  }
  return chain;
}

/** Return all descendant category ids (BFS), excluding the root itself. */
export async function collectDescendantIds(rootId: string): Promise<string[]> {
  const result = new Set<string>();
  let frontier: string[] = [rootId];
  for (let depth = 0; depth < 16 && frontier.length; depth++) {
    const children = await prisma.category.findMany({
      where: { parentId: { in: frontier } },
      select: { id: true },
    });
    frontier = [];
    for (const c of children) {
      if (!result.has(c.id)) {
        result.add(c.id);
        frontier.push(c.id);
      }
    }
  }
  return [...result];
}

/**
 * Merged attribute defs for a category, including those inherited from ancestors.
 * If a descendant declares an attribute already declared by an ancestor, the
 * descendant's settings win (override semantics).
 */
export async function collectInheritedAttributes(
  categoryId: string,
): Promise<InheritedAttribute[]> {
  const chain = await walkAncestors(categoryId);
  if (chain.length === 0) return [];

  const links = await prisma.categoryAttribute.findMany({
    where: { categoryId: { in: chain.map((c) => c.id) } },
    include: { attribute: true },
  });

  const ancestorById = new Map(chain.map((c) => [c.id, c]));
  // Order: process from root → this (so child overrides), using attributeId as key.
  const ordered = [...chain].reverse();
  const byAttrId = new Map<string, InheritedAttribute>();

  for (const cat of ordered) {
    const here = links.filter((l) => l.categoryId === cat.id);
    for (const link of here) {
      byAttrId.set(link.attributeId, {
        attribute: link.attribute,
        isRequired: link.isRequired,
        isFilterable: link.isFilterable,
        isVariationAxis: link.isVariationAxis,
        displayOrder: link.displayOrder,
        inheritedFrom: cat.id === categoryId ? null : { id: cat.id, name: cat.name },
      });
    }
  }

  return [...byAttrId.values()].sort((a, b) => a.displayOrder - b.displayOrder);
}

/** All attributes that apply to a product based on its categories (union, inherited). */
export async function collectProductAttributeDefs(
  productCategoryIds: string[],
): Promise<InheritedAttribute[]> {
  if (productCategoryIds.length === 0) return [];
  const merged = new Map<string, InheritedAttribute>();
  for (const catId of productCategoryIds) {
    const defs = await collectInheritedAttributes(catId);
    for (const d of defs) {
      // Keep stricter requirement and existing if duplicate
      const prev = merged.get(d.attribute.id);
      if (!prev || d.isRequired) merged.set(d.attribute.id, d);
    }
  }
  return [...merged.values()].sort((a, b) => a.displayOrder - b.displayOrder);
}

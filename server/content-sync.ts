// One-off catalogue corrections for databases created by an older version of the
// site. Each update only touches rows that still hold the OLD default value, so
// anything you have since changed in Admin is left alone. Safe to run on every start.
import { and, desc, eq, ilike, isNotNull, like } from "drizzle-orm";
import { db } from "./db";
import { adminSettings, galleryImages, products } from "@shared/schema";

const PRICE_FIXES = [
  { name: "9kg Cylinder Refill", oldPrice: 1100, newPrice: 1755 }, // 9kg x $1.95
  { name: "19kg Cylinder Refill", oldPrice: 2200, newPrice: 3705 }, // 19kg x $1.95
];

const IMAGE_FIXES = [
  { name: "Regulator Set", image: "/images/lpg-regulator.svg" },
  { name: "1.5m LPG Hose", image: "/images/lpg-hose.svg" },
  { name: "Conversion Kit", image: "/images/lpg-conversion-kit.svg" },
];

const CYLINDER_PHOTOS = [
  { name: "9kg Cylinder Refill", oldImage: "/images/lpg-9kg-cylinder.svg", image: "/images/db-gas-9kg.jpg" },
  { name: "19kg Cylinder Refill", oldImage: "/images/lpg-19kg-cylinder.svg", image: "/images/db-gas-19kg.jpg" },
  { name: "48kg Cylinder Purchase", oldImage: "/images/lpg-48kg-cylinder.svg", image: "/images/db-gas-48kg.jpg" },
  { name: "Empty 48kg Dual Valve Cylinder", oldImage: "/images/lpg-48kg-empty-cylinder.svg", image: "/images/db-gas-48kg-dual.jpg" },
];

// Adds the 48kg single valve swap once, at the current 48kg refill price and with
// no stock, so nothing can be sold until the real count is set in Admin. The
// marker means it is not added again if it is later deleted or renamed.
async function addSingleValveSwapOnce() {
  const key = "catalogue_added_48kg_sv_swap";
  const [done] = await db.select().from(adminSettings).where(eq(adminSettings.settingKey, key));
  if (done) return;
  const [refill] = await db.select().from(products).where(ilike(products.name, "48kg Cylinder Refill"));
  if (!refill) return; // no price to copy yet; try again on the next start
  await db.transaction(async (tx) => {
    const claimed = await tx
      .insert(adminSettings)
      .values({ settingKey: key, settingValue: "true", settingType: "boolean", description: "48kg single valve swap added to the shop" })
      .onConflictDoNothing()
      .returning();
    if (!claimed.length) return;
    await tx.insert(products).values({
      name: "48kg Single Valve Cylinder Swap",
      description: "For corporate and commercial customers. Hand in your empty DB Gas 48kg single valve cylinder and get a full one.",
      price: refill.price,
      category: "lpg",
      image: "/images/db-gas-48kg.jpg",
      badge: "Corporate",
      inStock: false,
      stockQuantity: 0,
      lowStockThreshold: 5,
      reorderLevel: 2,
    });
  });
}

export async function syncCatalogueDefaults() {
  try {
    await addSingleValveSwapOnce();
  } catch (err) {
    console.error("Could not add the 48kg swap product:", err);
  }
  try {
    for (const f of PRICE_FIXES) {
      await db
        .update(products)
        .set({ price: f.newPrice, updatedAt: new Date() })
        .where(and(eq(products.name, f.name), eq(products.price, f.oldPrice)));
    }
    for (const f of IMAGE_FIXES) {
      await db
        .update(products)
        .set({ image: f.image, updatedAt: new Date() })
        .where(and(eq(products.name, f.name), like(products.image, "https://images.unsplash.com/%")));
    }
    // Images linked to a product in the Gallery Manager before linking also set the
    // product picture: apply the newest one, but only over a built-in default drawing.
    const linked = await db
      .select()
      .from(galleryImages)
      .where(and(isNotNull(galleryImages.productId), eq(galleryImages.isActive, true)))
      .orderBy(desc(galleryImages.updatedAt));
    const done = new Set<number>();
    for (const g of linked) {
      if (!g.productId || done.has(g.productId)) continue;
      done.add(g.productId);
      await db
        .update(products)
        .set({ image: g.imageUrl, updatedAt: new Date() })
        .where(and(eq(products.id, g.productId), like(products.image, "/images/lpg-%")));
    }
    // Branded DB Gas cylinder photos replace the old built-in drawings
    // (only where the product still shows the original drawing).
    for (const f of CYLINDER_PHOTOS) {
      await db
        .update(products)
        .set({ image: f.image, updatedAt: new Date() })
        .where(and(eq(products.name, f.name), eq(products.image, f.oldImage)));
    }
  } catch (err) {
    console.error("Catalogue sync skipped:", err);
  }
}

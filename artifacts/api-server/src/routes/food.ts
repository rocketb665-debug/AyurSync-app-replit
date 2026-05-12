import { Router, type IRouter } from "express";
import {
  GetFoodByBarcodeParams,
  GetFoodByBarcodeResponse,
  CreateRishiAuditBody,
  CreateRishiAuditResponse,
} from "@workspace/api-zod";
import { randomUUID } from "crypto";
import { logger } from "../lib/logger";

const router: IRouter = Router();

interface OpenFoodFactsProduct {
  product_name?: string;
  brands?: string;
  image_url?: string;
  nutriscore_grade?: string;
  nova_group?: number;
  ingredients_text?: string;
  expiration_date?: string;
  quantity?: string;
  categories?: string;
  allergens_from_ingredients?: string;
  labels?: string;
  nutriments?: {
    "energy-kcal_100g"?: number;
    fat_100g?: number;
    "saturated-fat_100g"?: number;
    carbohydrates_100g?: number;
    sugars_100g?: number;
    fiber_100g?: number;
    proteins_100g?: number;
    salt_100g?: number;
    sodium_100g?: number;
  };
}

interface OpenFoodFactsResponse {
  status: number;
  product?: OpenFoodFactsProduct;
}

router.get("/food/barcode/:barcode", async (req, res): Promise<void> => {
  const rawBarcode = Array.isArray(req.params.barcode)
    ? req.params.barcode[0]
    : req.params.barcode;

  const params = GetFoodByBarcodeParams.safeParse({ barcode: rawBarcode });
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const barcode = params.data.barcode;

  try {
    const url = `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(barcode)}?fields=product_name,brands,image_url,nutriscore_grade,nova_group,ingredients_text,expiration_date,quantity,categories,allergens_from_ingredients,labels,nutriments`;

    req.log.info({ barcode }, "Fetching food product from Open Food Facts");

    const response = await fetch(url, {
      headers: {
        "User-Agent": "AyurSync-FoodScanner/1.0 (contact@ayursync.app)",
      },
    });

    if (!response.ok) {
      req.log.error({ barcode, status: response.status }, "Open Food Facts API error");
      res.status(500).json({ error: "External API error" });
      return;
    }

    const data = (await response.json()) as OpenFoodFactsResponse;

    if (data.status === 0 || !data.product) {
      res.status(404).json({ error: "Product not found" });
      return;
    }

    const p = data.product;
    const nutriments = p.nutriments ?? {};

    const product = {
      barcode,
      found: true,
      productName: p.product_name ?? null,
      brand: p.brands ?? null,
      imageUrl: p.image_url ?? null,
      nutriScore: p.nutriscore_grade ?? null,
      novaGroup: p.nova_group ?? null,
      ingredients: p.ingredients_text ?? null,
      expiryDate: p.expiration_date ?? null,
      quantity: p.quantity ?? null,
      categories: p.categories ?? null,
      allergens: p.allergens_from_ingredients ?? null,
      labels: p.labels ?? null,
      nutriments: {
        energy_kcal_100g: nutriments["energy-kcal_100g"] ?? null,
        fat_100g: nutriments.fat_100g ?? null,
        saturated_fat_100g: nutriments["saturated-fat_100g"] ?? null,
        carbohydrates_100g: nutriments.carbohydrates_100g ?? null,
        sugars_100g: nutriments.sugars_100g ?? null,
        fiber_100g: nutriments.fiber_100g ?? null,
        proteins_100g: nutriments.proteins_100g ?? null,
        salt_100g: nutriments.salt_100g ?? null,
        sodium_100g: nutriments.sodium_100g ?? null,
      },
    };

    res.json(GetFoodByBarcodeResponse.parse(product));
  } catch (err) {
    req.log.error({ err, barcode }, "Failed to fetch food product");
    res.status(500).json({ error: "Failed to fetch product data" });
  }
});

router.post("/food/audit", async (req, res): Promise<void> => {
  const parsed = CreateRishiAuditBody.safeParse(req.body);
  if (!parsed.success) {
    req.log.warn({ errors: parsed.error.message }, "Invalid Rishi Audit request body");
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const { product, userNotes } = parsed.data;
  const auditId = randomUUID();
  const timestamp = new Date().toISOString();

  const novaLabels: Record<number, string> = {
    1: "Unprocessed or minimally processed",
    2: "Processed culinary ingredients",
    3: "Processed foods",
    4: "Ultra-processed food and drink products",
  };

  const payload = {
    auditId,
    timestamp,
    product,
    userNotes: userNotes ?? null,
    ayurSyncData: {
      requestType: "RISHI_AUDIT",
      analysisTarget: product.productName ?? `Barcode ${product.barcode}`,
      nutritionSummary: {
        calories: product.nutriments?.energy_kcal_100g ?? null,
        macros: {
          fat: product.nutriments?.fat_100g ?? null,
          carbs: product.nutriments?.carbohydrates_100g ?? null,
          protein: product.nutriments?.proteins_100g ?? null,
        },
        processingLevel:
          product.novaGroup != null
            ? novaLabels[product.novaGroup] ?? null
            : null,
        nutriScore: product.nutriScore ?? null,
      },
    },
  };

  logger.info({ auditId, barcode: product.barcode }, "Rishi Audit payload created");
  res.json(CreateRishiAuditResponse.parse(payload));
});

export default router;

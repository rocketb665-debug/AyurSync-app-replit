import { Router, type IRouter } from "express";
import {
  GetFoodByBarcodeParams,
  GetFoodByBarcodeResponse,
  RecognizeFoodBody,
  CreateRishiAuditBody,
  CreateRishiAuditResponse,
} from "@workspace/api-zod";
import { ai } from "@workspace/integrations-gemini-ai";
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

const RED_FLAG_INGREDIENTS = [
  "palm oil",
  "refined sugar",
  "high fructose corn syrup",
  "corn syrup",
  "hydrogenated",
  "partially hydrogenated",
  "trans fat",
  "sodium benzoate",
  "potassium sorbate",
  "sodium nitrate",
  "sodium nitrite",
  "bha",
  "bht",
  "tbhq",
  "monosodium glutamate",
  "msg",
  "aspartame",
  "saccharin",
  "acesulfame",
  "sucralose",
  "artificial flavor",
  "artificial colour",
  "artificial color",
  "e102",
  "e110",
  "e122",
  "e123",
  "e124",
  "e129",
  "e133",
  "e211",
  "e220",
  "e250",
  "carrageenan",
  "xanthan gum",
  "sodium lauryl",
  "bleached flour",
  "enriched flour",
  "white sugar",
  "maida",
  "refined wheat",
  "refined oil",
];

function detectRedFlags(ingredientText: string): string[] {
  const lower = ingredientText.toLowerCase();
  return RED_FLAG_INGREDIENTS.filter((flag) => lower.includes(flag));
}

function classifyVedicTag(ingredientText: string, redFlags: string[]): { tag: string; reason: string } {
  const lower = ingredientText.toLowerCase();

  const tamasicKeywords = [
    "meat", "chicken", "beef", "pork", "fish", "egg", "alcohol", "onion", "garlic",
    "mushroom", "vinegar", "fermented",
  ];
  const rajasicKeywords = [
    "chilli", "chili", "pepper", "spice", "coffee", "tea", "chocolate", "cocoa",
    "caffeine", "ginger", "mustard",
  ];

  const hasTamasic = tamasicKeywords.some((k) => lower.includes(k));
  const hasRajasic = rajasicKeywords.some((k) => lower.includes(k));

  if (hasTamasic || redFlags.length >= 3) {
    return {
      tag: "Tamasic",
      reason: hasTamasic
        ? "Contains non-vegetarian or fermented ingredients that dull the mind and body."
        : "Contains multiple processed or artificial additives that create lethargy and toxicity.",
    };
  }

  if (hasRajasic || redFlags.length >= 1) {
    return {
      tag: "Rajasic",
      reason: hasRajasic
        ? "Contains stimulating spices or ingredients that excite the nervous system."
        : "Contains refined or processed ingredients that disturb mental clarity.",
    };
  }

  return {
    tag: "Sattvic",
    reason: "Ingredients appear natural and wholesome — supportive of clarity, health, and spiritual practice.",
  };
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

router.post("/food/recognize", async (req, res): Promise<void> => {
  const parsed = RecognizeFoodBody.safeParse(req.body);
  if (!parsed.success) {
    req.log.warn({ errors: parsed.error.message }, "Invalid food recognition request");
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const { imageBase64, mimeType } = parsed.data;

  const prompt = `You are an expert nutritionist and Ayurvedic food analyst. Analyze this food image and respond ONLY with valid JSON in exactly this format:
{
  "foodName": "string — specific food name (e.g. 'Masala Dosa', 'Chicken Biryani', 'Mixed Fruit Bowl')",
  "description": "string — 1-2 sentence description of the dish",
  "estimatedCalories": number or null — total kcal for the serving shown,
  "estimatedServingSize": "string — e.g. '1 bowl (300g)' or null",
  "ingredients": ["array", "of", "likely", "main", "ingredients"],
  "redFlagIngredients": ["list", "any", "ingredients", "that", "are", "processed", "or", "harmful", "like", "palm oil", "refined sugar"],
  "vedicTag": "Sattvic" | "Rajasic" | "Tamasic",
  "vedicReason": "string — explain why this food has that Vedic classification",
  "estimatedFat": number or null (grams),
  "estimatedCarbs": number or null (grams),
  "estimatedProtein": number or null (grams)
}

Vedic classification rules:
- Sattvic: Pure vegetarian, whole foods, no stimulants, promotes clarity (vegetables, fruits, whole grains, dairy, legumes)
- Rajasic: Stimulating — spicy, salty, or overly rich foods, onion, garlic, coffee (activates but disturbs)
- Tamasic: Dull — meat, fish, alcohol, fermented, stale, heavily processed (dulls mind and creates lethargy)

If you cannot identify the food clearly, make your best estimation. Always respond with valid JSON only.`;

  try {
    req.log.info({ mimeType }, "Running Gemini food recognition");

    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: [
        {
          role: "user",
          parts: [
            {
              inlineData: {
                mimeType,
                data: imageBase64,
              },
            },
            { text: prompt },
          ],
        },
      ],
      config: { maxOutputTokens: 8192, responseMimeType: "application/json" },
    });

    const rawText = response.text ?? "{}";
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(rawText) as Record<string, unknown>;
    } catch {
      req.log.error({ rawText }, "Gemini returned invalid JSON");
      res.status(500).json({ error: "AI returned invalid response" });
      return;
    }

    const ingredients = Array.isArray(parsed.ingredients)
      ? (parsed.ingredients as string[])
      : [];
    const ingredientText = ingredients.join(", ");
    const aiRedFlags = Array.isArray(parsed.redFlagIngredients)
      ? (parsed.redFlagIngredients as string[])
      : [];
    const detectedRedFlags = detectRedFlags(ingredientText);
    const combinedRedFlags = [...new Set([...aiRedFlags, ...detectedRedFlags])];

    const vedicTagRaw = typeof parsed.vedicTag === "string" ? parsed.vedicTag : "";
    const validVedicTags = ["Sattvic", "Rajasic", "Tamasic"] as const;
    const vedicTag = validVedicTags.includes(vedicTagRaw as (typeof validVedicTags)[number])
      ? (vedicTagRaw as "Sattvic" | "Rajasic" | "Tamasic")
      : classifyVedicTag(ingredientText, combinedRedFlags).tag as "Sattvic" | "Rajasic" | "Tamasic";

    const vedicReason =
      typeof parsed.vedicReason === "string"
        ? parsed.vedicReason
        : classifyVedicTag(ingredientText, combinedRedFlags).reason;

    const result = {
      foodName: typeof parsed.foodName === "string" ? parsed.foodName : "Unknown Food",
      description: typeof parsed.description === "string" ? parsed.description : "",
      estimatedCalories: typeof parsed.estimatedCalories === "number" ? parsed.estimatedCalories : null,
      estimatedServingSize: typeof parsed.estimatedServingSize === "string" ? parsed.estimatedServingSize : null,
      ingredients,
      redFlagIngredients: combinedRedFlags,
      vedicTag,
      vedicReason,
      nutriments: {
        energy_kcal_100g: typeof parsed.estimatedCalories === "number" ? parsed.estimatedCalories : null,
        fat_100g: typeof parsed.estimatedFat === "number" ? parsed.estimatedFat : null,
        saturated_fat_100g: null,
        carbohydrates_100g: typeof parsed.estimatedCarbs === "number" ? parsed.estimatedCarbs : null,
        sugars_100g: null,
        fiber_100g: null,
        proteins_100g: typeof parsed.estimatedProtein === "number" ? parsed.estimatedProtein : null,
        salt_100g: null,
        sodium_100g: null,
      },
    };

    req.log.info({ foodName: result.foodName, vedicTag }, "Food recognized successfully");
    res.json(result);
  } catch (err) {
    req.log.error({ err }, "Gemini food recognition failed");
    res.status(500).json({ error: "Food recognition failed" });
  }
});

router.post("/food/audit", async (req, res): Promise<void> => {
  const parsed = CreateRishiAuditBody.safeParse(req.body);
  if (!parsed.success) {
    req.log.warn({ errors: parsed.error.message }, "Invalid Rishi Audit request body");
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const { product, recognizedFood, userNotes, scanMode } = parsed.data;
  const auditId = randomUUID();
  const timestamp = new Date().toISOString();

  const novaLabels: Record<number, string> = {
    1: "Unprocessed or minimally processed",
    2: "Processed culinary ingredients",
    3: "Processed foods",
    4: "Ultra-processed food and drink products",
  };

  const analysisTarget =
    scanMode === "vision"
      ? recognizedFood?.foodName ?? "Unidentified Food"
      : product?.productName ?? `Barcode ${product?.barcode ?? "unknown"}`;

  const vedicTag = recognizedFood?.vedicTag ?? (() => {
    if (product?.ingredients) {
      const redFlags = detectRedFlags(product.ingredients);
      return classifyVedicTag(product.ingredients, redFlags).tag;
    }
    return null;
  })();

  const vedicReason = recognizedFood?.vedicReason ?? (() => {
    if (product?.ingredients) {
      const redFlags = detectRedFlags(product.ingredients);
      return classifyVedicTag(product.ingredients, redFlags).reason;
    }
    return null;
  })();

  const nutriments = scanMode === "vision"
    ? recognizedFood?.nutriments
    : product?.nutriments;

  const payload = {
    auditId,
    timestamp,
    product: product ?? null,
    recognizedFood: recognizedFood ?? null,
    userNotes: userNotes ?? null,
    scanMode: scanMode ?? "barcode",
    ayurSyncData: {
      requestType: "RISHI_AUDIT",
      analysisTarget,
      vedicTag: vedicTag ?? null,
      vedicReason: vedicReason ?? null,
      nutritionSummary: {
        calories: nutriments?.energy_kcal_100g ?? null,
        macros: {
          fat: nutriments?.fat_100g ?? null,
          carbs: nutriments?.carbohydrates_100g ?? null,
          protein: nutriments?.proteins_100g ?? null,
        },
        processingLevel:
          product?.novaGroup != null
            ? novaLabels[product.novaGroup] ?? null
            : null,
        nutriScore: product?.nutriScore ?? null,
      },
    },
  };

  logger.info({ auditId, analysisTarget, vedicTag }, "Rishi Audit payload created");
  res.json(CreateRishiAuditResponse.parse(payload));
});

export default router;

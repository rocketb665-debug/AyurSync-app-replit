import { useState } from "react";
import { useGetFoodByBarcode, useCreateRishiAudit, useRecognizeFood, getGetFoodByBarcodeQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";

import { Scanner } from "@/components/scanner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { AlertCircle, ArrowLeft, Camera, CheckCircle2, Copy, Leaf, Search, Loader2, ScanBarcode, CalendarDays } from "lucide-react";
import { useToast } from "@/hooks/use-toast";

type AppState = "idle" | "scanning" | "capturing" | "loading" | "results" | "vision_results" | "not_found" | "audit_complete";
type ScanMode = "barcode" | "vision";

const RED_FLAGS = ['palm oil','refined sugar','high fructose corn syrup','corn syrup','hydrogenated','trans fat','sodium benzoate','potassium sorbate','sodium nitrate','msg','monosodium glutamate','aspartame','saccharin','acesulfame','sucralose','artificial flavor','artificial colour','artificial color','carrageenan','bleached flour','enriched flour','maida','refined wheat','refined oil'];

function getVedicTag(ingredientText: string): { tag: string; reason: string } {
  const lower = ingredientText.toLowerCase();
  const tamasic = ['meat','chicken','beef','pork','fish','egg','alcohol','onion','garlic','mushroom','vinegar','fermented'];
  const rajasic = ['chilli','chili','pepper','spice','coffee','chocolate','caffeine','ginger','mustard'];
  if (tamasic.some(k => lower.includes(k))) return { tag: 'Tamasic', reason: 'Contains non-vegetarian or fermented ingredients that dull the mind.' };
  const redFlagCount = RED_FLAGS.filter(f => lower.includes(f)).length;
  if (rajasic.some(k => lower.includes(k)) || redFlagCount >= 1) return { tag: 'Rajasic', reason: 'Contains stimulating or processed ingredients that disturb clarity.' };
  return { tag: 'Sattvic', reason: 'Appears natural and wholesome — supportive of clarity and vitality.' };
}

export default function Home() {
  const [appState, setAppState] = useState<AppState>("idle");
  const [scanMode, setScanMode] = useState<ScanMode>("barcode");
  const [barcode, setBarcode] = useState<string>("");
  const [manualBarcode, setManualBarcode] = useState("");
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const { data: foodProduct, isFetching, error } = useGetFoodByBarcode(barcode, {
    query: {
      enabled: !!barcode && appState === "loading",
      queryKey: getGetFoodByBarcodeQueryKey(barcode)
    }
  });

  const recognizeMutation = useRecognizeFood();
  const auditMutation = useCreateRishiAudit();

  const handleScanSuccess = (decodedText: string) => {
    setBarcode(decodedText);
    setAppState("loading");
  };

  const handleCapture = (imageBase64: string, mimeType: string) => {
    setAppState("loading");
    recognizeMutation.mutate(
      { data: { imageBase64, mimeType } },
      {
        onSuccess: () => {
          setAppState("vision_results");
        },
        onError: () => {
          setAppState("not_found");
        }
      }
    );
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualBarcode.trim()) return;
    setBarcode(manualBarcode.trim());
    setAppState("loading");
  };

  const resetScanner = () => {
    setAppState("idle");
    setBarcode("");
    setManualBarcode("");
  };

  const sendToAyurSync = () => {
    if (appState === "results" && foodProduct) {
      auditMutation.mutate(
        { data: { product: foodProduct, scanMode: "barcode", userNotes: null } },
        {
          onSuccess: () => {
            setAppState("audit_complete");
          },
          onError: () => {
            toast({
              title: "Failed to create audit",
              description: "An error occurred while sending to AyurSync. Please try again.",
              variant: "destructive"
            });
          }
        }
      );
    } else if (appState === "vision_results" && recognizeMutation.data) {
      // Need a dummy product to satisfy type if required, but ideally backend accepts recognizedFood alone if it's optional.
      // Or pass empty string to required barcode and false to found.
      const dummyProduct = { barcode: "", found: false };
      auditMutation.mutate(
        { data: { product: dummyProduct, recognizedFood: recognizeMutation.data, scanMode: "vision", userNotes: null } },
        {
          onSuccess: () => {
            setAppState("audit_complete");
          },
          onError: () => {
            toast({
              title: "Failed to create audit",
              description: "An error occurred while sending to AyurSync. Please try again.",
              variant: "destructive"
            });
          }
        }
      );
    }
  };

  const copyToClipboard = () => {
    if (!auditMutation.data) return;
    navigator.clipboard.writeText(JSON.stringify(auditMutation.data, null, 2));
    toast({
      title: "Copied to clipboard",
      description: "Audit payload copied as JSON",
    });
  };

  if (appState === "loading" && !isFetching && barcode) {
    if (error || (foodProduct && !foodProduct.found)) {
      setAppState("not_found");
    } else if (foodProduct && foodProduct.found) {
      setAppState("results");
    }
  }

  const renderIdle = () => (
    <div className="flex flex-col items-center justify-center space-y-8 p-6 text-center h-[100dvh] relative overflow-hidden bg-background">
      <div className="absolute inset-0 pointer-events-none" style={{ background: 'radial-gradient(circle at center, rgba(16, 185, 129, 0.15) 0%, transparent 60%)' }} />
      <div className="z-10 w-24 h-24 rounded-full flex items-center justify-center text-primary bg-primary/10 mb-2">
        <Leaf className="w-12 h-12" />
      </div>
      <div className="z-10 space-y-2 max-w-md">
        <h1 className="text-4xl tracking-tight font-serif">AyurSync</h1>
        <p className="text-muted-foreground font-sans text-sm tracking-widest uppercase">
          Vedic Intelligence Scanner
        </p>
      </div>
      
      <div className="z-10 flex p-1 bg-muted rounded-full">
        <button 
          onClick={() => setScanMode("barcode")}
          className={`flex items-center px-4 py-2 rounded-full text-sm font-medium transition-all ${scanMode === "barcode" ? "bg-primary text-primary-foreground shadow-md ring-1 ring-ring" : "text-muted-foreground hover:text-foreground"}`}
          data-testid="mode-barcode"
        >
          <ScanBarcode className="w-4 h-4 mr-2" />
          Barcode
        </button>
        <button 
          onClick={() => setScanMode("vision")}
          className={`flex items-center px-4 py-2 rounded-full text-sm font-medium transition-all ${scanMode === "vision" ? "bg-primary text-primary-foreground shadow-md ring-1 ring-ring" : "text-muted-foreground hover:text-foreground"}`}
          data-testid="mode-vision"
        >
          <Camera className="w-4 h-4 mr-2" />
          Vision
        </button>
      </div>

      <div className="z-10 w-full max-w-sm flex flex-col items-center gap-4">
        {scanMode === "barcode" && (
          <form onSubmit={handleManualSubmit} className="flex gap-2 w-full max-w-xs mb-4">
            <Input
              value={manualBarcode}
              onChange={(e) => setManualBarcode(e.target.value)}
              placeholder="Barcode number"
              className="flex-1 font-mono text-sm bg-background/50 backdrop-blur"
              data-testid="input-manual-barcode"
            />
            <Button type="submit" variant="secondary" data-testid="button-submit-manual">
              <Search className="h-4 w-4" />
            </Button>
          </form>
        )}
        <Button 
          size="lg" 
          className="w-full max-w-xs text-lg py-6 rounded-2xl bg-gradient-to-r from-emerald-600 to-emerald-400 hover:from-emerald-500 hover:to-emerald-300 border-none shadow-lg text-primary-foreground font-medium"
          onClick={() => setAppState(scanMode === "barcode" ? "scanning" : "capturing")}
          data-testid="button-start-scan"
        >
          Begin Scan
        </Button>
      </div>
    </div>
  );

  const renderScanning = () => (
    <div className="flex flex-col h-[100dvh] bg-black">
      <div className="absolute top-0 left-0 right-0 p-4 z-20 flex items-center">
        <Button variant="ghost" size="icon" className="text-white bg-black/20 hover:bg-black/40 backdrop-blur" onClick={resetScanner} data-testid="button-cancel-scan">
          <ArrowLeft className="h-5 w-5" />
        </Button>
      </div>
      <div className="flex-1 relative">
        <Scanner mode="barcode" onScanSuccess={handleScanSuccess} onCapture={handleCapture} />
        
        {/* Animated scan line */}
        <div className="absolute left-0 right-0 h-1 bg-emerald-500 shadow-[0_0_15px_rgba(16,185,129,1)] z-10 scan-line" />
        
        {/* Corner brackets */}
        <div className="absolute inset-0 pointer-events-none flex items-center justify-center z-10">
          <div className="w-[250px] h-[150px] relative">
            <div className="absolute -left-1 -top-1 w-6 h-6 border-t-2 border-l-2 border-emerald-500" />
            <div className="absolute -right-1 -top-1 w-6 h-6 border-t-2 border-r-2 border-emerald-500" />
            <div className="absolute -left-1 -bottom-1 w-6 h-6 border-b-2 border-l-2 border-emerald-500" />
            <div className="absolute -right-1 -bottom-1 w-6 h-6 border-b-2 border-r-2 border-emerald-500" />
          </div>
        </div>

        <div className="absolute bottom-8 left-4 right-4 z-20">
          <div className="glass rounded-2xl p-4 shadow-xl">
            <p className="text-center text-sm font-medium mb-3 text-emerald-100">Scanning for barcode...</p>
            <form onSubmit={handleManualSubmit} className="flex gap-2">
              <Input
                value={manualBarcode}
                onChange={(e) => setManualBarcode(e.target.value)}
                placeholder="Enter manually"
                className="flex-1 font-mono text-sm bg-black/40 border-emerald-500/20 text-white placeholder:text-emerald-100/50"
                data-testid="input-fallback-barcode"
              />
              <Button type="submit" variant="secondary" className="bg-emerald-500/20 text-emerald-100 hover:bg-emerald-500/30" data-testid="button-submit-fallback">
                Search
              </Button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );

  const renderCapturing = () => (
    <div className="flex flex-col h-[100dvh] bg-black">
      <div className="absolute top-0 left-0 right-0 p-4 z-20 flex items-center">
        <Button variant="ghost" size="icon" className="text-white bg-black/20 hover:bg-black/40 backdrop-blur" onClick={resetScanner} data-testid="button-cancel-capture">
          <ArrowLeft className="h-5 w-5" />
        </Button>
      </div>
      <div className="flex-1 relative">
        <Scanner mode="vision" onScanSuccess={handleScanSuccess} onCapture={handleCapture} />
      </div>
    </div>
  );

  const renderLoading = () => (
    <div className="flex flex-col items-center justify-center h-[100dvh] space-y-6 bg-background">
      <div className="relative">
        <div className="absolute inset-0 bg-primary/20 rounded-full animate-ping" />
        <div className="relative bg-background rounded-full p-4 border border-primary/20 shadow-[0_0_30px_rgba(16,185,129,0.15)]">
          <Leaf className="h-10 w-10 text-primary" />
        </div>
      </div>
      <div className="text-center space-y-2">
        <h2 className="text-2xl font-serif">Consulting the Rishi<span className="animate-pulse">...</span></h2>
        <p className="text-muted-foreground font-mono text-sm">
          {scanMode === "barcode" ? barcode : "Analyzing image..."}
        </p>
      </div>
    </div>
  );

  const renderResults = () => {
    if (!foodProduct) return null;

    const nutriColors: Record<string, string> = {
      'a': 'bg-emerald-600',
      'b': 'bg-green-500',
      'c': 'bg-yellow-500',
      'd': 'bg-orange-500',
      'e': 'bg-red-600'
    };
    const novaColors: Record<number, string> = {
      1: 'bg-emerald-600',
      2: 'bg-lime-500',
      3: 'bg-amber-500',
      4: 'bg-red-600'
    };
    const nScore = foodProduct.nutriScore?.toLowerCase() || '';
    const scoreColor = nutriColors[nScore] || 'bg-muted';
    const novaColor = foodProduct.novaGroup ? novaColors[foodProduct.novaGroup] : 'bg-muted';

    const calories = foodProduct.nutriments?.energy_kcal_100g || 0;
    const fat = foodProduct.nutriments?.fat_100g || 0;
    const carbs = foodProduct.nutriments?.carbohydrates_100g || 0;
    const protein = foodProduct.nutriments?.proteins_100g || 0;
    const totalMacros = fat + carbs + protein || 1;

    const sugars = foodProduct.nutriments?.sugars_100g || 0;
    const fiber = foodProduct.nutriments?.fiber_100g || 0;
    const salt = foodProduct.nutriments?.salt_100g || 0;

    const ingredientString = foodProduct.ingredients || '';
    const vedicAnalysis = getVedicTag(ingredientString);

    const ingredientsList = ingredientString.split(',').map(s => s.trim()).filter(Boolean);

    return (
      <div className="flex flex-col min-h-[100dvh] pb-28 bg-background">
        <div className="flex items-center p-4 border-b border-white/5 sticky top-0 bg-background/80 backdrop-blur z-20">
          <Button variant="ghost" size="icon" onClick={resetScanner} data-testid="button-back-results">
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <h2 className="ml-2 font-serif text-xl">Analysis</h2>
        </div>

        <div className="p-4 space-y-4">
          {/* CARD 1 - Product Header */}
          <div className="glass rounded-2xl p-4 flex gap-4 items-center">
            {foodProduct.imageUrl ? (
              <img src={foodProduct.imageUrl} alt={foodProduct.productName || 'Product'} className="rounded-xl w-24 h-24 object-contain bg-white/5 p-2" />
            ) : (
              <div className="w-24 h-24 rounded-xl bg-white/5 flex items-center justify-center">
                <Leaf className="w-8 h-8 text-muted-foreground" />
              </div>
            )}
            <div className="flex-1 min-w-0">
              <h1 className="text-2xl font-serif font-medium leading-tight truncate">{foodProduct.productName || 'Unknown Product'}</h1>
              {foodProduct.brand && <p className="text-sm text-muted-foreground truncate">{foodProduct.brand}</p>}
              <div className="flex flex-wrap gap-2 mt-2">
                {foodProduct.nutriScore && (
                  <Badge className={`${scoreColor} text-white hover:${scoreColor} border-transparent px-2 py-0.5 text-xs font-bold`}>
                    Score {foodProduct.nutriScore.toUpperCase()}
                  </Badge>
                )}
                {foodProduct.novaGroup && (
                  <Badge className={`${novaColor} text-white hover:${novaColor} border-transparent px-2 py-0.5 text-xs font-bold`}>
                    NOVA {foodProduct.novaGroup}
                  </Badge>
                )}
              </div>
              {foodProduct.expiryDate && (
                <div className="flex items-center gap-1 mt-2 text-xs text-muted-foreground">
                  <CalendarDays className="w-3 h-3" />
                  {foodProduct.expiryDate}
                </div>
              )}
            </div>
          </div>

          {/* CARD 2 - Nutrition */}
          <div className="glass rounded-2xl p-4">
            <div className="flex items-baseline justify-between mb-4">
              <span className="text-sm font-medium">Energy</span>
              <span className="text-4xl font-serif text-primary">{calories} <span className="text-sm font-sans text-muted-foreground">kcal</span></span>
            </div>
            
            <div className="w-full h-3 flex rounded-full overflow-hidden mb-3">
              <div style={{ width: (fat / totalMacros * 100) + "%" }} className="bg-orange-400" />
              <div style={{ width: (carbs / totalMacros * 100) + "%" }} className="bg-yellow-400" />
              <div style={{ width: (protein / totalMacros * 100) + "%" }} className="bg-emerald-500" />
            </div>

            <div className="flex justify-between text-xs font-medium mb-4">
              <span className="text-orange-400">Fat {Math.round(fat)}g</span>
              <span className="text-yellow-400">Carbs {Math.round(carbs)}g</span>
              <span className="text-emerald-500">Protein {Math.round(protein)}g</span>
            </div>

            <div className="grid grid-cols-3 gap-2 border-t border-white/10 pt-4">
              <div className="text-center">
                <p className="text-[10px] text-muted-foreground uppercase">Sugars</p>
                <p className="font-mono text-sm">{sugars}g</p>
              </div>
              <div className="text-center">
                <p className="text-[10px] text-muted-foreground uppercase">Fiber</p>
                <p className="font-mono text-sm">{fiber}g</p>
              </div>
              <div className="text-center">
                <p className="text-[10px] text-muted-foreground uppercase">Salt</p>
                <p className="font-mono text-sm">{salt}g</p>
              </div>
            </div>
          </div>

          {/* CARD 3 - Ingredients */}
          <div className="glass rounded-2xl p-4">
            <h3 className="font-serif text-lg mb-3 flex items-center gap-2">
              <Leaf className="w-4 h-4 text-primary" />
              Ingredients
            </h3>
            {ingredientsList.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {ingredientsList.map((ing, i) => {
                  const isRedFlag = RED_FLAGS.some(f => ing.toLowerCase().includes(f));
                  if (isRedFlag) {
                    return (
                      <Badge key={i} className="bg-red-500/20 text-red-400 border-red-500/30 hover:bg-red-500/30 font-normal">
                        <AlertCircle className="w-3 h-3 mr-1" />
                        {ing}
                      </Badge>
                    );
                  }
                  return (
                    <Badge key={i} variant="outline" className="text-muted-foreground font-normal border-white/10">
                      {ing}
                    </Badge>
                  );
                })}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">Not available</p>
            )}
          </div>

          {/* CARD 4 - Vedic Analysis */}
          <div className="glass rounded-2xl p-6 text-center">
            <h3 className="font-serif text-sm text-muted-foreground uppercase tracking-widest mb-4">Vedic Classification</h3>
            
            {vedicAnalysis.tag === 'Sattvic' && (
              <Badge className="bg-emerald-500/20 text-emerald-400 border-emerald-500/30 hover:bg-emerald-500/20 text-lg py-1 px-4 mb-3 shadow-[0_0_15px_rgba(16,185,129,0.2)]">
                Sattvic
              </Badge>
            )}
            {vedicAnalysis.tag === 'Rajasic' && (
              <Badge className="bg-amber-500/20 text-amber-400 border-amber-500/30 hover:bg-amber-500/20 text-lg py-1 px-4 mb-3">
                Rajasic
              </Badge>
            )}
            {vedicAnalysis.tag === 'Tamasic' && (
              <Badge className="bg-red-500/20 text-red-400 border-red-500/30 hover:bg-red-500/20 text-lg py-1 px-4 mb-3">
                Tamasic
              </Badge>
            )}
            
            <p className="text-sm text-muted-foreground leading-relaxed">
              {vedicAnalysis.reason}
            </p>
          </div>
        </div>

        <div className="fixed bottom-0 left-0 right-0 p-4 bg-background/80 backdrop-blur border-t border-white/5 z-20">
          <Button 
            className="w-full max-w-md mx-auto flex py-6 text-lg rounded-2xl shadow-lg bg-gradient-to-r from-emerald-600 to-emerald-400 hover:from-emerald-500 hover:to-emerald-300 text-primary-foreground border-none font-medium" 
            onClick={sendToAyurSync}
            disabled={auditMutation.isPending}
            data-testid="button-send-audit"
          >
            {auditMutation.isPending ? (
              <Loader2 className="mr-2 h-5 w-5 animate-spin" />
            ) : (
              <Leaf className="mr-2 h-5 w-5" />
            )}
            Consult the Council
          </Button>
        </div>
      </div>
    );
  };

  const renderVisionResults = () => {
    const recognizedFood = recognizeMutation.data;
    if (!recognizedFood) return null;

    const calories = recognizedFood.estimatedCalories || 0;
    const fat = recognizedFood.nutriments?.fat_100g || 0;
    const carbs = recognizedFood.nutriments?.carbohydrates_100g || 0;
    const protein = recognizedFood.nutriments?.proteins_100g || 0;
    const totalMacros = fat + carbs + protein || 1;

    return (
      <div className="flex flex-col min-h-[100dvh] pb-28 bg-background">
        <div className="flex items-center p-4 border-b border-white/5 sticky top-0 bg-background/80 backdrop-blur z-20">
          <Button variant="ghost" size="icon" onClick={resetScanner} data-testid="button-back-results">
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <h2 className="ml-2 font-serif text-xl">Vision Analysis</h2>
        </div>

        <div className="p-4 space-y-4">
          <div className="glass rounded-2xl p-4">
            <h1 className="text-2xl font-serif font-medium leading-tight mb-2">{recognizedFood.foodName}</h1>
            <p className="text-sm text-muted-foreground">{recognizedFood.description}</p>
          </div>

          <div className="glass rounded-2xl p-4">
            <div className="flex items-baseline justify-between mb-4">
              <span className="text-sm font-medium">Estimated Energy</span>
              <span className="text-4xl font-serif text-primary">{calories} <span className="text-sm font-sans text-muted-foreground">kcal</span></span>
            </div>
            
            <div className="w-full h-3 flex rounded-full overflow-hidden mb-3">
              <div style={{ width: (fat / totalMacros * 100) + "%" }} className="bg-orange-400" />
              <div style={{ width: (carbs / totalMacros * 100) + "%" }} className="bg-yellow-400" />
              <div style={{ width: (protein / totalMacros * 100) + "%" }} className="bg-emerald-500" />
            </div>

            <div className="flex justify-between text-xs font-medium">
              <span className="text-orange-400">Fat ~{Math.round(fat)}g</span>
              <span className="text-yellow-400">Carbs ~{Math.round(carbs)}g</span>
              <span className="text-emerald-500">Protein ~{Math.round(protein)}g</span>
            </div>
          </div>

          <div className="glass rounded-2xl p-4">
            <h3 className="font-serif text-lg mb-3 flex items-center gap-2">
              <Leaf className="w-4 h-4 text-primary" />
              Detected Ingredients
            </h3>
            <div className="flex flex-wrap gap-2">
              {recognizedFood.ingredients.map((ing, i) => {
                const isRedFlag = recognizedFood.redFlagIngredients?.includes(ing);
                if (isRedFlag) {
                  return (
                    <Badge key={i} className="bg-red-500/20 text-red-400 border-red-500/30 hover:bg-red-500/30 font-normal">
                      <AlertCircle className="w-3 h-3 mr-1" />
                      {ing}
                    </Badge>
                  );
                }
                return (
                  <Badge key={i} variant="outline" className="text-muted-foreground font-normal border-white/10">
                    {ing}
                  </Badge>
                );
              })}
            </div>
          </div>

          <div className="glass rounded-2xl p-6 text-center">
            <h3 className="font-serif text-sm text-muted-foreground uppercase tracking-widest mb-4">Vedic Classification</h3>
            
            {recognizedFood.vedicTag === 'Sattvic' && (
              <Badge className="bg-emerald-500/20 text-emerald-400 border-emerald-500/30 hover:bg-emerald-500/20 text-lg py-1 px-4 mb-3 shadow-[0_0_15px_rgba(16,185,129,0.2)]">
                Sattvic
              </Badge>
            )}
            {recognizedFood.vedicTag === 'Rajasic' && (
              <Badge className="bg-amber-500/20 text-amber-400 border-amber-500/30 hover:bg-amber-500/20 text-lg py-1 px-4 mb-3">
                Rajasic
              </Badge>
            )}
            {recognizedFood.vedicTag === 'Tamasic' && (
              <Badge className="bg-red-500/20 text-red-400 border-red-500/30 hover:bg-red-500/20 text-lg py-1 px-4 mb-3">
                Tamasic
              </Badge>
            )}
            
            <p className="text-sm text-muted-foreground leading-relaxed">
              {recognizedFood.vedicReason}
            </p>
          </div>
        </div>

        <div className="fixed bottom-0 left-0 right-0 p-4 bg-background/80 backdrop-blur border-t border-white/5 z-20">
          <Button 
            className="w-full max-w-md mx-auto flex py-6 text-lg rounded-2xl shadow-lg bg-gradient-to-r from-emerald-600 to-emerald-400 hover:from-emerald-500 hover:to-emerald-300 text-primary-foreground border-none font-medium" 
            onClick={sendToAyurSync}
            disabled={auditMutation.isPending}
            data-testid="button-send-vision-audit"
          >
            {auditMutation.isPending ? (
              <Loader2 className="mr-2 h-5 w-5 animate-spin" />
            ) : (
              <Leaf className="mr-2 h-5 w-5" />
            )}
            Consult the Council
          </Button>
        </div>
      </div>
    );
  };

  const renderNotFound = () => (
    <div className="flex flex-col items-center justify-center h-[100dvh] space-y-6 p-6 text-center bg-background">
      <div className="w-20 h-20 rounded-full bg-muted flex items-center justify-center">
        <Search className="w-10 h-10 text-muted-foreground" />
      </div>
      <div className="space-y-2">
        <h2 className="text-2xl font-serif">Uncharted Territory</h2>
        <p className="text-muted-foreground font-sans">
          This item is not in our sacred records.
        </p>
      </div>
      <Button variant="outline" size="lg" className="mt-4 rounded-xl border-white/10" onClick={resetScanner} data-testid="button-retry-not-found">
        Try Again
      </Button>
    </div>
  );

  const renderAuditComplete = () => {
    const payload = auditMutation.data;
    if (!payload) return null;

    return (
      <div className="flex flex-col min-h-[100dvh] bg-background">
        <div className="flex items-center p-4 border-b border-white/5 sticky top-0 bg-background/80 backdrop-blur z-20">
          <Button variant="ghost" size="icon" onClick={resetScanner} data-testid="button-back-audit">
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <h2 className="ml-2 font-serif text-xl">Sacred Record</h2>
        </div>
        
        <div className="p-4 space-y-6 flex-1 flex flex-col items-center">
          <div className="w-16 h-16 rounded-full bg-emerald-500/20 flex items-center justify-center text-emerald-400 mb-2 mt-8 shadow-[0_0_20px_rgba(16,185,129,0.2)]">
            <CheckCircle2 className="w-8 h-8" />
          </div>
          
          <h1 className="text-2xl font-serif text-center">Sacred Record Created</h1>
          <p className="text-sm font-mono text-muted-foreground text-center">
            ID: {payload.auditId.substring(0, 8)}...
          </p>

          <div className="w-full glass rounded-xl overflow-hidden mt-4">
            <ScrollArea className="h-64 w-full p-4">
              <pre className="text-xs font-mono text-emerald-400 whitespace-pre-wrap break-all" data-testid="text-audit-json">
                {JSON.stringify(payload, null, 2)}
              </pre>
            </ScrollArea>
          </div>
          
          <div className="w-full grid grid-cols-2 gap-4 mt-auto pt-8">
            <Button variant="outline" className="py-6 rounded-xl border-white/10" onClick={copyToClipboard} data-testid="button-copy-json">
              <Copy className="mr-2 h-4 w-4" />
              Copy JSON
            </Button>
            <Button className="py-6 rounded-xl bg-primary text-primary-foreground hover:bg-primary/90 border-none" onClick={resetScanner} data-testid="button-scan-again">
              <ScanBarcode className="mr-2 h-4 w-4" />
              Scan Another
            </Button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-dvh w-full bg-background text-foreground max-w-md mx-auto relative overflow-hidden">
      {appState === "idle" && renderIdle()}
      {appState === "scanning" && renderScanning()}
      {appState === "capturing" && renderCapturing()}
      {appState === "loading" && renderLoading()}
      {appState === "results" && renderResults()}
      {appState === "vision_results" && renderVisionResults()}
      {appState === "not_found" && renderNotFound()}
      {appState === "audit_complete" && renderAuditComplete()}
    </div>
  );
}

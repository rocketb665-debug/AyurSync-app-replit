import { useState } from "react";
import { useGetFoodByBarcode, useCreateRishiAudit } from "@workspace/api-client-react";
import { getGetFoodByBarcodeQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";

import { Scanner } from "@/components/scanner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { AlertCircle, ArrowLeft, Camera, Check, Copy, Leaf, Search, Loader2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";

type AppState = "idle" | "scanning" | "loading" | "results" | "not_found" | "audit_complete";

export default function Home() {
  const [appState, setAppState] = useState<AppState>("idle");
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

  const auditMutation = useCreateRishiAudit();

  const handleScanSuccess = (decodedText: string) => {
    setBarcode(decodedText);
    setAppState("loading");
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
    if (!foodProduct) return;
    auditMutation.mutate(
      { data: { product: foodProduct, userNotes: null } },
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
  };

  const copyToClipboard = () => {
    if (!auditMutation.data) return;
    navigator.clipboard.writeText(JSON.stringify(auditMutation.data, null, 2));
    toast({
      title: "Copied to clipboard",
      description: "Audit payload copied as JSON",
    });
  };

  // State transitions based on query results
  if (appState === "loading" && !isFetching) {
    if (error || (foodProduct && !foodProduct.found)) {
      setAppState("not_found");
    } else if (foodProduct && foodProduct.found) {
      setAppState("results");
    }
  }

  const renderIdle = () => (
    <div className="flex flex-col items-center justify-center space-y-8 p-6 text-center h-full min-h-[60vh]">
      <div className="w-24 h-24 rounded-full bg-primary/10 flex items-center justify-center">
        <Leaf className="w-12 h-12 text-primary" />
      </div>
      <div className="space-y-2 max-w-md">
        <h1 className="text-3xl tracking-tight">AyurSync Scanner</h1>
        <p className="text-muted-foreground text-lg font-sans">
          Discover the Ayurvedic impact of your food. Scan a barcode to consult the Rishi intelligence.
        </p>
      </div>
      <Button 
        size="lg" 
        className="w-full max-w-sm text-lg py-6 rounded-xl"
        onClick={() => setAppState("scanning")}
        data-testid="button-start-scan"
      >
        <Camera className="mr-2 h-5 w-5" />
        Tap to Scan
      </Button>
      <div className="w-full max-w-sm space-y-4">
        <div className="relative">
          <div className="absolute inset-0 flex items-center">
            <span className="w-full border-t" />
          </div>
          <div className="relative flex justify-center text-xs uppercase">
            <span className="bg-background px-2 text-muted-foreground">Or enter manually</span>
          </div>
        </div>
        <form onSubmit={handleManualSubmit} className="flex gap-2">
          <Input
            value={manualBarcode}
            onChange={(e) => setManualBarcode(e.target.value)}
            placeholder="Barcode number"
            className="flex-1 font-mono text-sm"
            data-testid="input-manual-barcode"
          />
          <Button type="submit" variant="secondary" data-testid="button-submit-manual">
            <Search className="h-4 w-4" />
          </Button>
        </form>
      </div>
    </div>
  );

  const renderScanning = () => (
    <div className="flex flex-col h-full min-h-[80vh]">
      <div className="flex items-center p-4 border-b">
        <Button variant="ghost" size="icon" onClick={resetScanner} data-testid="button-cancel-scan">
          <ArrowLeft className="h-5 w-5" />
        </Button>
        <h2 className="ml-2 font-serif text-xl">Scanning</h2>
      </div>
      <div className="flex-1 flex flex-col bg-black relative">
        <Scanner onScanSuccess={handleScanSuccess} />
        <div className="absolute bottom-8 left-0 right-0 px-6 z-10">
          <Card className="bg-background/95 backdrop-blur border-none shadow-xl">
            <CardContent className="p-4">
              <form onSubmit={handleManualSubmit} className="flex gap-2">
                <Input
                  value={manualBarcode}
                  onChange={(e) => setManualBarcode(e.target.value)}
                  placeholder="Enter barcode manually"
                  className="flex-1 font-mono text-sm bg-background"
                  data-testid="input-fallback-barcode"
                />
                <Button type="submit" variant="secondary" data-testid="button-submit-fallback">
                  Search
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );

  const renderLoading = () => (
    <div className="flex flex-col items-center justify-center h-full min-h-[60vh] space-y-6">
      <Loader2 className="h-12 w-12 animate-spin text-primary" />
      <div className="text-center space-y-2">
        <h2 className="text-2xl font-serif">Consulting Records</h2>
        <p className="text-muted-foreground font-mono text-sm">Searching for barcode: {barcode}</p>
      </div>
    </div>
  );

  const renderResults = () => {
    if (!foodProduct) return null;

    const nutriColors: Record<string, string> = {
      'a': 'bg-green-600',
      'b': 'bg-green-500',
      'c': 'bg-yellow-500',
      'd': 'bg-orange-500',
      'e': 'bg-red-600'
    };
    const nScore = foodProduct.nutriScore?.toLowerCase() || '';
    const scoreColor = nutriColors[nScore] || 'bg-muted';

    const calories = foodProduct.nutriments?.energy_kcal_100g || 0;
    const fat = foodProduct.nutriments?.fat_100g || 0;
    const carbs = foodProduct.nutriments?.carbohydrates_100g || 0;
    const protein = foodProduct.nutriments?.proteins_100g || 0;
    const totalMacros = fat + carbs + protein || 1; // avoid division by zero

    return (
      <div className="flex flex-col min-h-[100dvh] pb-24">
        <div className="flex items-center p-4 border-b sticky top-0 bg-background/80 backdrop-blur z-20">
          <Button variant="ghost" size="icon" onClick={resetScanner} data-testid="button-back-results">
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <h2 className="ml-2 font-serif text-xl">Analysis</h2>
        </div>

        <div className="p-4 space-y-6">
          <div className="flex flex-col items-center text-center space-y-4">
            {foodProduct.imageUrl ? (
              <div className="w-32 h-32 rounded-2xl overflow-hidden shadow-md bg-white p-2">
                <img src={foodProduct.imageUrl} alt={foodProduct.productName || 'Product'} className="w-full h-full object-contain" />
              </div>
            ) : (
              <div className="w-32 h-32 rounded-2xl bg-muted flex items-center justify-center">
                <Leaf className="w-8 h-8 text-muted-foreground" />
              </div>
            )}
            
            <div>
              <h1 className="text-3xl font-serif leading-tight">{foodProduct.productName || 'Unknown Product'}</h1>
              {foodProduct.brand && <p className="text-lg text-muted-foreground font-sans">{foodProduct.brand}</p>}
            </div>
            
            <div className="flex flex-wrap justify-center gap-2 pt-2">
              {foodProduct.nutriScore && (
                <Badge variant="outline" className={`${scoreColor} text-white border-transparent px-3 py-1 font-mono text-sm uppercase`}>
                  Nutri-Score: {foodProduct.nutriScore}
                </Badge>
              )}
              {foodProduct.novaGroup && (
                <Badge variant="outline" className="px-3 py-1 font-mono text-sm bg-secondary text-secondary-foreground border-transparent">
                  NOVA: {foodProduct.novaGroup}
                </Badge>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <Card className="bg-card">
              <CardContent className="p-4 text-center">
                <p className="text-sm text-muted-foreground uppercase tracking-wider font-mono">Calories</p>
                <p className="text-3xl font-serif mt-1">{calories}</p>
                <p className="text-xs text-muted-foreground mt-1">per 100g</p>
              </CardContent>
            </Card>
            <Card className="bg-card">
              <CardContent className="p-4 flex flex-col justify-center h-full">
                <p className="text-sm text-muted-foreground uppercase tracking-wider font-mono mb-2 text-center">Macros</p>
                <div className="w-full h-4 flex rounded-full overflow-hidden">
                  <div style={{ width: `${(fat / totalMacros) * 100}%` }} className="bg-orange-400" title={`Fat: ${fat}g`} />
                  <div style={{ width: `${(carbs / totalMacros) * 100}%` }} className="bg-yellow-400" title={`Carbs: ${carbs}g`} />
                  <div style={{ width: `${(protein / totalMacros) * 100}%` }} className="bg-green-500" title={`Protein: ${protein}g`} />
                </div>
                <div className="flex justify-between text-[10px] mt-2 font-mono text-muted-foreground">
                  <span className="text-orange-600 dark:text-orange-400">Fat {Math.round(fat)}g</span>
                  <span className="text-yellow-600 dark:text-yellow-400">Carb {Math.round(carbs)}g</span>
                  <span className="text-green-600 dark:text-green-500">Pro {Math.round(protein)}g</span>
                </div>
              </CardContent>
            </Card>
          </div>

          <Accordion type="single" collapsible className="w-full bg-card rounded-xl border px-4">
            <AccordionItem value="ingredients" className="border-none">
              <AccordionTrigger className="font-serif text-lg py-4">Ingredients</AccordionTrigger>
              <AccordionContent>
                <ScrollArea className="h-[200px] w-full rounded-md border p-4 bg-muted/30">
                  <p className="text-sm leading-relaxed font-sans">{foodProduct.ingredients || 'Ingredients not available.'}</p>
                </ScrollArea>
              </AccordionContent>
            </AccordionItem>
          </Accordion>

          {foodProduct.allergens && (
            <Card className="border-destructive/20 bg-destructive/5">
              <CardHeader className="py-3 px-4 flex flex-row items-center gap-2">
                <AlertCircle className="w-5 h-5 text-destructive" />
                <CardTitle className="text-base font-serif text-destructive">Allergens</CardTitle>
              </CardHeader>
              <CardContent className="px-4 pb-4">
                <p className="text-sm text-destructive/80 font-mono">{foodProduct.allergens}</p>
              </CardContent>
            </Card>
          )}

        </div>

        <div className="fixed bottom-0 left-0 right-0 p-4 bg-background/80 backdrop-blur border-t z-20">
          <Button 
            className="w-full py-6 text-lg rounded-xl shadow-lg" 
            onClick={sendToAyurSync}
            disabled={auditMutation.isPending}
            data-testid="button-send-audit"
          >
            {auditMutation.isPending ? (
              <Loader2 className="mr-2 h-5 w-5 animate-spin" />
            ) : (
              <Leaf className="mr-2 h-5 w-5" />
            )}
            Consult Rishi Audit
          </Button>
        </div>
      </div>
    );
  };

  const renderNotFound = () => (
    <div className="flex flex-col items-center justify-center h-full min-h-[60vh] space-y-6 p-6 text-center">
      <div className="w-20 h-20 rounded-full bg-muted flex items-center justify-center">
        <Search className="w-10 h-10 text-muted-foreground" />
      </div>
      <div className="space-y-2">
        <h2 className="text-2xl font-serif">Product Not Found</h2>
        <p className="text-muted-foreground font-sans">
          We couldn't locate this item in the database.
          <br/>
          <span className="font-mono text-sm mt-2 block">Barcode: {barcode}</span>
        </p>
      </div>
      <Button variant="outline" size="lg" className="mt-4 rounded-xl" onClick={resetScanner} data-testid="button-retry-not-found">
        <Camera className="mr-2 h-5 w-5" />
        Scan Again
      </Button>
    </div>
  );

  const renderAuditComplete = () => {
    const payload = auditMutation.data;
    if (!payload) return null;

    return (
      <div className="flex flex-col min-h-[100dvh]">
        <div className="flex items-center p-4 border-b sticky top-0 bg-background/80 backdrop-blur z-20">
          <Button variant="ghost" size="icon" onClick={resetScanner} data-testid="button-back-audit">
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <h2 className="ml-2 font-serif text-xl">Sacred Record</h2>
        </div>
        
        <div className="p-4 space-y-6 flex-1">
          <div className="text-center space-y-2">
            <div className="mx-auto w-16 h-16 rounded-full bg-primary/20 flex items-center justify-center text-primary mb-4">
              <Check className="w-8 h-8" />
            </div>
            <h1 className="text-2xl font-serif">Audit Generated</h1>
            <p className="text-muted-foreground text-sm">The Rishi intelligence has received the data.</p>
          </div>

          <Card className="bg-[#fdfbf7] dark:bg-[#1a2620] border-[#e2dfd5] dark:border-[#2a3630] shadow-md rounded-xl overflow-hidden">
            <CardHeader className="border-b border-inherit bg-[#f5f2e9] dark:bg-[#121c17] py-3 flex flex-row items-center justify-between">
              <CardTitle className="text-sm font-mono text-muted-foreground">Payload Envelope</CardTitle>
              <Button variant="ghost" size="sm" onClick={copyToClipboard} data-testid="button-copy-json">
                <Copy className="h-4 w-4 mr-2" />
                Copy JSON
              </Button>
            </CardHeader>
            <CardContent className="p-0">
              <ScrollArea className="h-[400px] w-full p-4">
                <pre className="text-xs font-mono text-[#3a4f41] dark:text-[#a0af9a] whitespace-pre-wrap break-words" data-testid="text-audit-json">
                  {JSON.stringify(payload, null, 2)}
                </pre>
              </ScrollArea>
            </CardContent>
          </Card>
          
          <Button className="w-full py-6 text-lg rounded-xl" variant="outline" onClick={resetScanner} data-testid="button-scan-again">
            <Camera className="mr-2 h-5 w-5" />
            Scan Another Item
          </Button>
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-dvh w-full bg-background text-foreground max-w-md mx-auto shadow-2xl relative">
      {appState === "idle" && renderIdle()}
      {appState === "scanning" && renderScanning()}
      {appState === "loading" && renderLoading()}
      {appState === "results" && renderResults()}
      {appState === "not_found" && renderNotFound()}
      {appState === "audit_complete" && renderAuditComplete()}
    </div>
  );
}
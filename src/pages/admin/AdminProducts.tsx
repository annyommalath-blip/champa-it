import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/context/AuthContext";
import { Plus, Pencil, Trash2, Search, X, Upload, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import ImageCropper from "@/components/ImageCropper";
import { formatMoney, CURRENCY_SYMBOLS } from "@/lib/currency";

const CURRENCIES = ["USD", "LAK", "THB"] as const;

const CONDITIONS = [
  { value: "new", label: "New" },
  { value: "refurbished", label: "Refurbished" },
  { value: "clearance", label: "Clearance" },
  { value: "open_box", label: "Open-box" },
  { value: "pre_loved", label: "Pre-loved" },
] as const;

interface Product {
  id: string;
  name: string;
  description: string;
  long_description: string | null;
  shipping_returns: string | null;
  warranty_info: string | null;
  price: number;
  currency: string;
  category: string;
  condition: string;
  images: string[] | null;
  in_stock: boolean;
  stock_quantity: number;
  rating: number | null;
  specs: Record<string, string> | null;
}

const emptyProduct = {
  name: "", description: "", long_description: "", shipping_returns: "", warranty_info: "", price: 0, currency: "USD", category: "Uncategorized",
  condition: "new",
  images: [] as string[], in_stock: true, stock_quantity: 0, rating: 0, specs: {} as Record<string, string>,
};


export default function AdminProducts() {
  const { user } = useAuth();
  const [products, setProducts] = useState<Product[]>([]);
  const [search, setSearch] = useState("");
  const [onlyNeedsPhoto, setOnlyNeedsPhoto] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [form, setForm] = useState(emptyProduct);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [cropperOpen, setCropperOpen] = useState(false);
  const [rawImageSrc, setRawImageSrc] = useState<string | null>(null);
  const [rawImageFile, setRawImageFile] = useState<File | null>(null);

  const fetchProducts = async () => {
    const { data } = await supabase.from("products").select("*").order("created_at", { ascending: false });
    setProducts((data as Product[]) || []);
  };

  useEffect(() => { fetchProducts(); }, []);

  const openCreate = () => {
    setEditing(null);
    setForm(emptyProduct);
    setDialogOpen(true);
  };

  const openEdit = (p: Product) => {
    setEditing(p);
    setForm({
      name: p.name, description: p.description, long_description: p.long_description || "",
      shipping_returns: p.shipping_returns || "", warranty_info: p.warranty_info || "",
      price: p.price, currency: p.currency || "USD", category: p.category,
      condition: p.condition || "new",
      images: p.images || [],
      in_stock: p.in_stock, stock_quantity: p.stock_quantity || 0, rating: p.rating || 0, specs: (p.specs || {}) as Record<string, string>,
    });
    setDialogOpen(true);
  };

  const handleSave = async () => {
    if (!form.name.trim()) { toast.error("Product name is required"); return; }
    setLoading(true);
    const payload = {
      name: form.name,
      description: form.description,
      long_description: form.long_description,
      shipping_returns: form.shipping_returns,
      warranty_info: form.warranty_info,
      price: form.price,
      currency: form.currency,
      category: form.category,
      condition: form.condition,
      images: form.images.length ? form.images : ["/placeholder.svg"],
      in_stock: form.in_stock,
      stock_quantity: form.stock_quantity,
      rating: form.rating,
      specs: form.specs,
      created_by: user?.id,
    };

    if (editing) {
      const { error } = await supabase.from("products").update(payload).eq("id", editing.id);
      if (error) toast.error(error.message); else toast.success("Product updated");
    } else {
      const { error } = await supabase.from("products").insert(payload);
      if (error) toast.error(error.message); else toast.success("Product created");
    }
    setLoading(false);
    setDialogOpen(false);
    fetchProducts();
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Delete this product?")) return;
    const { error } = await supabase.from("products").delete().eq("id", id);
    if (error) toast.error(error.message); else { toast.success("Product deleted"); fetchProducts(); }
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) { toast.error("Please select an image file"); return; }
    if (file.size > 5 * 1024 * 1024) { toast.error("Image must be under 5MB"); return; }

    // Read file and open cropper
    const reader = new FileReader();
    reader.onload = () => {
      setRawImageSrc(reader.result as string);
      setRawImageFile(file);
      setCropperOpen(true);
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const handleCropComplete = async (croppedBlob: Blob) => {
    setCropperOpen(false);
    setRawImageSrc(null);
    setUploading(true);

    const ext = rawImageFile?.name.split(".").pop() || "jpg";
    const path = `${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
    const { error } = await supabase.storage.from("product-images").upload(path, croppedBlob, { contentType: "image/jpeg" });
    if (error) { toast.error("Upload failed: " + error.message); setUploading(false); return; }
    const { data: urlData } = supabase.storage.from("product-images").getPublicUrl(path);
    setForm({ ...form, images: [...form.images, urlData.publicUrl] });
    setUploading(false);
    setRawImageFile(null);
  };

  const removeImage = (i: number) => {
    setForm({ ...form, images: form.images.filter((_, idx) => idx !== i) });
  };

  // A listing still needs a real photo when it has none, the grey placeholder,
  // or an auto-created illustration (stored under the catalog/ folder).
  const needsPhoto = (p: Product) => {
    const img = p.images?.[0];
    return !img || img === "/placeholder.svg" || img.includes("/product-images/catalog/");
  };
  const needsPhotoCount = products.filter(needsPhoto).length;

  const filtered = products.filter((p) =>
    (!onlyNeedsPhoto || needsPhoto(p)) &&
    (p.name.toLowerCase().includes(search.toLowerCase()) ||
      p.category.toLowerCase().includes(search.toLowerCase()))
  );

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold">Products</h1>
          <p className="text-sm text-muted-foreground">{products.length} total products</p>
        </div>
        <Button onClick={openCreate} size="sm" className="gap-2 shrink-0">
          <Plus className="w-4 h-4" /> Add Product
        </Button>
      </div>


      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <Input
          placeholder="Search products..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="pl-9"
        />
      </div>

      <div className="flex gap-2">
        <Button size="sm" variant={onlyNeedsPhoto ? "outline" : "default"} onClick={() => setOnlyNeedsPhoto(false)}>
          All ({products.length})
        </Button>
        <Button size="sm" variant={onlyNeedsPhoto ? "default" : "outline"} onClick={() => setOnlyNeedsPhoto(true)}>
          Needs real photo ({needsPhotoCount})
        </Button>
      </div>

      <div className="grid gap-4">
        {filtered.map((p) => (
          <Card key={p.id}>
            <CardContent className="flex items-center gap-4 py-4">
              <img
                src={p.images?.[0] || "/placeholder.svg"}
                alt={p.name}
                className="w-16 h-16 rounded-lg object-cover bg-muted"
              />
              <div className="flex-1 min-w-0">
                <p className="font-semibold text-sm truncate">{p.name}</p>
                <p className="text-xs text-muted-foreground">{p.category}</p>
                <p className="text-sm font-bold text-primary mt-0.5">{formatMoney(p.price, p.currency)}</p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Stock: {p.stock_quantity ?? 0}
                  {needsPhoto(p) && <span className="ml-2 text-amber-700">· Needs real photo</span>}
                </p>
              </div>
              <span className={`text-xs px-2 py-1 rounded-full ${p.in_stock ? "bg-green-100 text-green-700" : "bg-red-100 text-red-700"}`}>
                {p.in_stock ? "In Stock" : "Out of Stock"}
              </span>
              <div className="flex gap-1">
                <Button variant="ghost" size="icon" onClick={() => openEdit(p)}>
                  <Pencil className="w-4 h-4" />
                </Button>
                <Button variant="ghost" size="icon" onClick={() => handleDelete(p.id)} className="text-destructive">
                  <Trash2 className="w-4 h-4" />
                </Button>
              </div>
            </CardContent>
          </Card>
        ))}
        {filtered.length === 0 && (
          <p className="text-center text-muted-foreground py-8">No products found.</p>
        )}
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit Product" : "New Product"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <label className="text-xs font-medium text-muted-foreground">Name *</label>
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground">Description</label>
              <textarea
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                rows={2}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
              />
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground">Specification</label>
              <textarea
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                rows={4}
                value={form.long_description}
                onChange={(e) => setForm({ ...form, long_description: e.target.value })}
                placeholder="One spec per line, e.g. Processor: Intel i7"
              />
              <p className="text-[11px] text-muted-foreground mt-1">Line breaks are preserved on the listing page.</p>
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground">Shipping &amp; Returns</label>
              <textarea
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                rows={3}
                value={form.shipping_returns}
                onChange={(e) => setForm({ ...form, shipping_returns: e.target.value })}
                placeholder="Shipping and return policy for this product"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground">Warranty &amp; Support</label>
              <textarea
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                rows={3}
                value={form.warranty_info}
                onChange={(e) => setForm({ ...form, warranty_info: e.target.value })}
                placeholder="Warranty terms and support contact"
              />
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
              <div>
                <label className="text-xs font-medium text-muted-foreground">Price</label>
                <Input type="number" value={form.price} onChange={(e) => setForm({ ...form, price: +e.target.value })} />
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground">Currency</label>
                <select
                  value={form.currency}
                  onChange={(e) => setForm({ ...form, currency: e.target.value })}
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                >
                  {CURRENCIES.map((c) => (
                    <option key={c} value={c}>{CURRENCY_SYMBOLS[c]} {c}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground">Category</label>
                <Input value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} />
              </div>
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground">Condition</label>
              <select
                value={form.condition}
                onChange={(e) => setForm({ ...form, condition: e.target.value })}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              >
                {CONDITIONS.map((c) => (
                  <option key={c.value} value={c.value}>{c.label}</option>
                ))}
              </select>
              <p className="text-[11px] text-muted-foreground mt-1">
                Non-"New" items appear under Outlet Deals on the home page.
              </p>
            </div>
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-2">
                <input type="checkbox" checked={form.in_stock} onChange={(e) => setForm({ ...form, in_stock: e.target.checked })} className="rounded" />
                <label className="text-sm">In Stock</label>
              </div>
              <div className="flex-1">
                <label className="text-xs font-medium text-muted-foreground">Stock Qty</label>
                <Input type="number" min={0} value={form.stock_quantity} onChange={(e) => setForm({ ...form, stock_quantity: +e.target.value })} />
              </div>
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground">Images</label>
              <label className="flex items-center gap-2 mt-1 px-4 py-3 border-2 border-dashed border-border rounded-lg cursor-pointer hover:border-primary/50 transition-colors">
                <input type="file" accept="image/*" onChange={handleImageUpload} className="hidden" disabled={uploading} />
                {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4 text-muted-foreground" />}
                <span className="text-sm text-muted-foreground">{uploading ? "Uploading..." : "Click to upload image"}</span>
              </label>
              {form.images.length > 0 && (
                <div className="flex flex-wrap gap-2 mt-2">
                  {form.images.map((url, i) => (
                    <div key={i} className="relative group">
                      <img src={url} alt="" className="w-16 h-16 rounded-lg object-cover border border-border" />
                      <button onClick={() => removeImage(i)} className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-destructive text-destructive-foreground text-xs flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <Button onClick={handleSave} disabled={loading} className="w-full">
              {loading ? "Saving..." : editing ? "Update Product" : "Create Product"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      {rawImageSrc && (
        <ImageCropper
          open={cropperOpen}
          imageSrc={rawImageSrc}
          onClose={() => { setCropperOpen(false); setRawImageSrc(null); setRawImageFile(null); }}
          onCropComplete={handleCropComplete}
          aspectRatio={1}
        />
      )}
    </div>
  );
}

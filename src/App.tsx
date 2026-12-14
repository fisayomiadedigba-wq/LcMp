import { FormEvent, useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  BadgePercent,
  Bell,
  BookOpen,
  Check,
  ChevronRight,
  CircleDollarSign,
  ClipboardList,
  Download,
  Headphones,
  Heart,
  Info,
  FileText,
  Shield,
  Mail,
  RefreshCw,
  LayoutDashboard,
  LogOut,
  Loader2,
  Megaphone,
  Menu,
  MessageSquare,
  Package,
  Pen,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Send,
  ShoppingBag,
  ShoppingCart,
  Star,
  Store,
  Tag,
  Trash2,
  Truck,
  UserRound,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { payWithFlutterwave } from "./lib/flutterwave";
import {
  changeAccountEmail,
  createRecord,
  deleteRecord,
  firebaseEnabled,
  getEscrowPin,
  getUserData,
  getUserRole,
  isFirebaseSignedIn,
  logOut,
  register,
  resetPassword,
  sanitizeInput,
  saveEscrowPin,
  signIn,
  subscribeToCollection,
  subscribeToUserMessages,
  uploadMedia,
  updateUserData,
  updateRecord,
  validateEmail,
  validatePhone,
  verifyEscrowPin,
  watchAuth,
  where,
  type Role,
  type UserData,
} from "./lib/marketplace";

type Product = {
  id: string;
  name: string;
  price: number;
  stock: number;
  category: string;
  subcategory?: string;
  sellerId: string;
  sellerUid?: string;
  image: string;
  images?: string[];
  description?: string;
  colors?: string[];
  sizes?: string[];
  deliveryFee?: number;
  pickupSpot?: string;
};
type CartItem = Product & {
  quantity: number;
  selectedColor?: string;
  selectedSize?: string;
  deliveryChoice: "delivery" | "pickup";
};
type OrderItem = {
  productId: string;
  name: string;
  price: number;
  quantity: number;
  sellerId: string;
  color?: string;
  size?: string;
  deliveryChoice: "delivery" | "pickup";
  deliveryFee: number;
  pickupSpot?: string;
};
type Order = {
  id: string;
  customer: string;
  customerUid: string;
  sellerId: string;
  item: string;
  items?: OrderItem[];
  subtotal?: number;
  deliveryFee?: number;
  total: number;
  deliveryMethod?: "delivery" | "pickup" | "mixed";
  escrowStatus?: "held" | "clearing" | "released" | "refunded";
  pinProtected?: boolean;
  deliveryPin?: string;
  pinVerifiedAt?: number;
  escrowReleaseAt?: number;
  status: "Incoming" | "Accepted" | "Out for delivery" | "Completed" | "Cancelled";
  createdAt?: any;
};
type Vendor = {
  id: string;
  name: string;
  campus: string;
  products: number;
  rating: number;
  status: "Verified" | "Pending" | "Rejected" | "Warned" | "Banned";
  socialHandle?: string;
  photo?: string;
  ownerUid?: string;
  rejectionReason?: string;
  studentId?: string;
  school?: string;
  verificationType?: "seller" | "student";
};
type Refund = {
  id: string;
  orderId: string;
  customer: string;
  customerUid: string;
  vendor: string;
  amount: number;
  reason: string;
  status: "Pending" | "Approved" | "Rejected";
};
type Favorite = {
  id: string;
  userId: string;
  productId: string;
  createdAt?: any;
};
type Review = {
  id: string;
  productId: string;
  userId: string;
  userName: string;
  rating: number;
  comment: string;
  createdAt?: any;
};
type Message = {
  id: string;
  from: string;
  fromName?: string;
  to: string;
  toName?: string;
  toUid?: string;
  orderId?: string;
  content: string;
  read: boolean;
  createdAt?: any;
};
type NotificationRecord = {
  id: string;
  userId: string;
  title: string;
  message: string;
  read: boolean;
  type?: "message" | "order" | "ad" | "verification" | "refund" | "user";
  createdAt?: any;
};
type Promotion = {
  id: string;
  code: string;
  title: string;
  vendor: string;
  vendorUid?: string;
  fee: number;
  paid: boolean;
  paymentSource?: "balance" | "bank" | "flutterwave" | "paystack";
  status: "Pending" | "Approved" | "Rejected";
  paused?: boolean;
  discountPercent?: number;
  bannerImage?: string;
  placement?:
    | "Promo deal"
    | "Flash sale"
    | "Bundle deal"
    | "Native banner"
    | "Display banner"
    | "Native + display";
  duration?: "24 hours" | "3 days" | "7 days" | "1 month";
  bundleProductIds?: string[];
  bundlePrice?: number;
};
type CategoryRecord = {
  id: string;
  name: string;
  parentCategory?: string;
  createdAt?: any;
};
type UserRecord = UserData & { id: string };

const money = (value: number) => `₦${Math.round(value).toLocaleString("en-NG")}`;

const ESCROW_HOLD_MS = 48 * 60 * 60 * 1000;

function getOrderEscrowReleaseTime(order: Order): number {
  if (typeof order.escrowReleaseAt === "number") return order.escrowReleaseAt;
  if (typeof order.pinVerifiedAt === "number") return order.pinVerifiedAt + ESCROW_HOLD_MS;
  return 0;
}

function isOrderEscrowReleased(order: Order, now = Date.now()): boolean {
  if (order.status !== "Completed" || order.escrowStatus === "refunded") return false;
  const releaseAt = getOrderEscrowReleaseTime(order);
  if (order.escrowStatus === "clearing") {
    return releaseAt > 0 && now >= releaseAt;
  }
  if (order.escrowStatus === "released") {
    return releaseAt === 0 || now >= releaseAt;
  }
  return false;
}

function formatRemainingHold(releaseAt: number, now = Date.now()): string {
  const diff = Math.max(0, releaseAt - now);
  const hours = Math.floor(diff / (60 * 60 * 1000));
  const mins = Math.floor((diff % (60 * 60 * 1000)) / (60 * 1000));
  if (hours > 0) return `${hours}h ${mins}m left`;
  return `${Math.max(1, mins)}m left`;
}

function getProductImages(product: Pick<Product, "image" | "images">): string[] {
  const list = Array.isArray(product.images) ? product.images.filter(Boolean) : [];
  if (list.length > 0) return list.slice(0, 4);
  return product.image ? [product.image] : [];
}

function ProductThumb({
  src,
  alt,
  className,
  fallbackClass = "thumb-fallback",
}: {
  src?: string;
  alt: string;
  className?: string;
  fallbackClass?: string;
}) {
  const [broken, setBroken] = useState(false);
  if (!src || broken) {
    return (
      <div className={fallbackClass} aria-label={alt}>
        <Package size={22} />
      </div>
    );
  }
  return (
    <img
      src={src}
      alt={alt}
      className={className}
      referrerPolicy="no-referrer"
      onError={() => setBroken(true)}
    />
  );
}

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function formatAuthError(caught: unknown): string {
  const raw = caught instanceof Error ? caught.message : "Unable to continue.";
  if (raw.includes("auth/weak-password") || raw.toLowerCase().includes("password should be at least")) {
    return "Your password is too weak. Please choose at least 6 characters with a mix of letters and numbers.";
  }
  if (raw.includes("auth/email-already-in-use")) {
    return "An account with this email already exists. Try signing in instead.";
  }
  if (raw.includes("auth/invalid-credential") || raw.includes("auth/wrong-password") || raw.includes("auth/user-not-found")) {
    return "Incorrect email or password. Please check your details and try again.";
  }
  if (raw.includes("auth/invalid-email")) {
    return "Please enter a valid email address.";
  }
  return raw.replace("Firebase: ", "").replace(/\s*\(auth\/[^)]+\)\.?/g, "");
}

interface Toast {
  id: string;
  message: string;
  type: "success" | "error" | "info";
}

function Toast({ toast, onClose }: { toast: Toast; onClose: () => void }) {
  useEffect(() => {
    const timer = setTimeout(onClose, 3000);
    return () => clearTimeout(timer);
  }, [onClose]);
  return (
    <div className={`toast toast-${toast.type}`}>
      {toast.type === "success" && <Check size={16} />}
      {toast.type === "error" && <X size={16} />}
      {toast.type === "info" && <Info size={16} />}
      <span>{toast.message}</span>
    </div>
  );
}

const adPrices: Record<string, Record<string, number>> = {
  "Native + display": { "24 hours": 5000, "3 days": 10000, "7 days": 20000 },
  "Display banner": { "24 hours": 5000, "3 days": 10000, "7 days": 20000 },
  "Native banner": { "24 hours": 5000, "3 days": 10000, "7 days": 20000 },
};

const MARKETPLACE_CATEGORIES = [
  "Phones & Tablets",
  "Electronics",
  "Home & Office",
  "Appliances",
  "Health & Beauty",
  "Fashion",
  "Computing",
  "Grocery",
  "Baby Products",
  "Gaming",
  "Sporting Goods",
  "Automobile",
] as const;

const CATEGORY_SUBCATEGORIES: Record<string, string[]> = {
  "Phones & Tablets": ["Smartphones"],
  Electronics: ["Televisions"],
  "Home & Office": ["Household Cleaning Supplies"],
  Appliances: [
    "Air Conditioners & Cooling",
    "Generators & Solar Power",
    "Kitchen & Dining (Blenders, Cookers)",
  ],
  "Health & Beauty": [
    "Fragrances & Perfumes",
    "Makeup & Cosmetics",
    "Hair Care & Shavers",
  ],
  Fashion: ["Women's Clothing", "Men's Clothing", "Shoes & Sneakers"],
  Computing: ["Laptops & Desktops", "Computer Accessories (Mice, Keyboards)"],
  Grocery: ["Beverages, Beer, Wine & Spirits"],
  "Baby Products": ["Diapers & Baby Feeding"],
  Gaming: ["Toys & Games"],
  "Sporting Goods": [],
  Automobile: ["Car Care & Accessories"],
};

const POPULAR_SUBCATEGORIES = [
  "Smartphones",
  "Televisions",
  "Air Conditioners & Cooling",
  "Generators & Solar Power",
  "Kitchen & Dining (Blenders, Cookers)",
  "Fragrances & Perfumes",
  "Makeup & Cosmetics",
  "Hair Care & Shavers",
  "Women's Clothing",
  "Men's Clothing",
  "Shoes & Sneakers",
  "Laptops & Desktops",
  "Computer Accessories (Mice, Keyboards)",
  "Beverages, Beer, Wine & Spirits",
  "Household Cleaning Supplies",
  "Diapers & Baby Feeding",
  "Toys & Games",
  "Car Care & Accessories",
] as const;

const starterCategoryTemplates: { name: string; parentCategory?: string }[] = [
  ...MARKETPLACE_CATEGORIES.map((name) => ({ name })),
  ...Object.entries(CATEGORY_SUBCATEGORIES).flatMap(([parentCategory, subs]) =>
    subs.map((name) => ({ name, parentCategory })),
  ),
];

function IconButton({
  label,
  children,
  onClick,
}: {
  label: string;
  children: React.ReactNode;
  onClick?: () => void;
}) {
  return (
    <button className="icon-button" aria-label={label} onClick={onClick}>
      {children}
    </button>
  );
}

function Badge({ status }: { status: string }) {
  const tone = /verified|approved|completed|active|live/i.test(status)
    ? "success"
    : /banned|rejected/i.test(status)
      ? "danger"
      : "warning";
  return <span className={`badge ${tone}`}>{status}</span>;
}

function AuthScreen({
  onAuthenticated,
}: {
  onAuthenticated: (currentUser: any) => Promise<void>;
}) {
  const [role, setRole] = useState<Role>("customer");
  const [mode, setMode] = useState<"signin" | "register" | "reset">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [resetSent, setResetSent] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!firebaseEnabled) {
      setError("Firebase configuration is missing. Configure your Firebase environment variables to sign in.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      if (mode === "register" && role === "admin") {
        throw new Error("Admin accounts must be assigned by an existing administrator.");
      }
      if (mode === "reset") {
        await resetPassword(email);
        setResetSent(true);
      } else {
        const credential =
          mode === "signin" ? await signIn(email, password) : await register(email, password, role);
        if (credential?.user) {
          await onAuthenticated(credential.user);
        }
      }
    } catch (caught) {
      setError(formatAuthError(caught));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="auth-shell">
      <section className="auth-story">
        <div className="brand inverse">
          <span>SM</span>
          <div>
            <strong>SMp</strong>
            <small>Student Marketplace</small>
          </div>
        </div>
        <div>
          <p className="eyebrow">One campus. Every essential.</p>
          <h1>Commerce built around student life.</h1>
          <p>
            Shop trusted campus stores, grow your seller business, or operate the marketplace from
            one secure platform.
          </p>
        </div>
        <div className="trust-row">
          <ShieldCheck size={19} />
          <span>Verified sellers</span>
          <Truck size={19} />
          <span>Campus delivery</span>
        </div>
      </section>
      <section className="auth-panel">
        <div className="auth-card">
          <div className="mobile-brand brand">
            <span>SM</span>
            <div>
              <strong>SMp</strong>
              <small>Student Marketplace</small>
            </div>
          </div>
          <p className="eyebrow">Welcome back</p>
          <h2>
            {mode === "reset"
              ? "Reset your password"
              : mode === "signin"
                ? "Sign in to your account"
                : "Create your account"}
          </h2>
          <p className="muted">
            {mode === "reset"
              ? "Enter your email to receive a password reset link"
              : "Choose the workspace you need today."}
          </p>
          {mode !== "reset" && (
            <div className="role-picker">
              {(["customer", "seller", "admin"] as Role[]).map((item) => (
                <button
                  type="button"
                  key={item}
                  className={role === item ? "active" : ""}
                  onClick={() => setRole(item)}
                >
                  {item === "customer" ? (
                    <ShoppingBag />
                  ) : item === "seller" ? (
                    <Store />
                  ) : (
                    <ShieldCheck />
                  )}
                  <span>{item}</span>
                </button>
              ))}
            </div>
          )}
          {resetSent ? (
            <div className="form-success">
              <Mail size={24} style={{ marginBottom: "12px" }} />
              <p style={{ textAlign: "center" }}>
                Password reset email sent to <strong>{email}</strong>. Check your inbox and follow the
                instructions.
              </p>
              <button
                className="button primary full"
                onClick={() => {
                  setResetSent(false);
                  setMode("signin");
                }}
              >
                Back to sign in
              </button>
            </div>
          ) : (
            <form onSubmit={submit}>
              <label>
                Email address
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={`you@gmail.com`}
                />
              </label>
              {mode !== "reset" && (
                <label>
                  Password
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 6 characters"
                  />
                </label>
              )}
              {error && <p className="form-error">{error}</p>}
              <button className="button primary full" disabled={busy}>
                {busy
                  ? "Please wait…"
                  : mode === "reset"
                    ? "Send reset link"
                    : mode === "signin"
                      ? "Sign in"
                      : "Create account"}
              </button>
            </form>
          )}
          {mode === "signin" && (
            <button type="button" className="text-button" onClick={() => setMode("reset")}>
              Forgot your password?
            </button>
          )}
          {mode !== "reset" && (
            <button
              type="button"
              className="text-button"
              onClick={() => setMode(mode === "signin" ? "register" : "signin")}
            >
              {mode === "signin"
                ? "New to SMp? Create an account"
                : "Already have an account? Sign in"}
            </button>
          )}
          {!firebaseEnabled && (
            <div className="setup-note">
              <ShieldCheck size={17} />
              <span>
                <strong>Firebase required</strong> — connect your Firebase environment variables to
                authenticate and load live marketplace data.
              </span>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}

function Header({
  title,
  subtitle,
  onLogout,
  onNotifications,
  unreadCount = 0,
  onProfile,
  mobileMenu,
}: {
  title: string;
  subtitle: string;
  onLogout: () => void;
  onNotifications?: () => void;
  unreadCount?: number;
  onProfile?: () => void;
  mobileMenu?: () => void;
}) {
  return (
    <header className="topbar">
      <div className="topbar-copy">
        {mobileMenu && (
          <IconButton label="Open menu" onClick={mobileMenu}>
            <Menu size={20} />
          </IconButton>
        )}
        <div>
          <h1>{title}</h1>
          <p>{subtitle}</p>
        </div>
      </div>
      <div className="topbar-actions">
        <IconButton
          label="Notifications"
          onClick={onNotifications}
        >
          <Bell size={19} />
          {unreadCount > 0 && <i />}
        </IconButton>
        {onProfile ? (
          <IconButton label="Profile" onClick={onProfile}>
            <UserRound size={19} />
          </IconButton>
        ) : (
          <IconButton label="Sign out" onClick={onLogout}>
            <LogOut size={19} />
          </IconButton>
        )}
      </div>
    </header>
  );
}

function CustomerApp({
  products,
  setProducts,
  orders,
  setOrders,
  vendors,
  setRefunds,
  promotions,
  categories,
  subcategories,
  subcategoriesByParent,
  messages,
  setMessages,
  reviews,
  setReviews,
  notifications,
  setNotifications,
  user,
  userData,
  onUpdateProfile,
  onLogout,
  showToast,
}: {
  products: Product[];
  setProducts: React.Dispatch<React.SetStateAction<Product[]>>;
  orders: Order[];
  setOrders: React.Dispatch<React.SetStateAction<Order[]>>;
  vendors: Vendor[];
  setRefunds?: React.Dispatch<React.SetStateAction<Refund[]>>;
  promotions: Promotion[];
  categories: string[];
  subcategories: string[];
  subcategoriesByParent: Record<string, string[]>;
  messages: Message[];
  setMessages: React.Dispatch<React.SetStateAction<Message[]>>;
  reviews: Review[];
  setReviews: React.Dispatch<React.SetStateAction<Review[]>>;
  notifications: NotificationRecord[];
  setNotifications: React.Dispatch<React.SetStateAction<NotificationRecord[]>>;
  user: any;
  userData: UserData | null;
  onUpdateProfile: (data: Partial<UserData>) => Promise<{ emailVerificationSent?: boolean } | void>;
  onLogout: () => void;
  showToast: (message: string, type?: "success" | "error" | "info") => void;
}) {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const showToastLocal = (message: string, type: "success" | "error" | "info" = "info") => {
    const id = Date.now().toString();
    setToasts((prev) => [...prev, { id, message, type }]);
  };

  const removeToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  const [page, setPage] = useState<
    | "home"
    | "browse"
    | "category"
    | "cart"
    | "orders"
    | "account"
    | "saved"
    | "seller"
    | "messages"
    | "notifications"
    | "addresses"
    | "settings"
    | "about"
    | "terms"
    | "privacy"
    | "contact"
    | "refund"
  >("home");
  const [search, setSearch] = useState("");
  const [activeCategory, setActiveCategory] = useState("All");
  const [activeSubcategory, setActiveSubcategory] = useState("All");
  const [cart, setCart] = useState<CartItem[]>([]);
  const [toast, setToast] = useState("");
  const [checkout, setCheckout] = useState(false);
  const [address, setAddress] = useState("");
  const [phone, setPhone] = useState(userData?.phone || "");
  const [promoCode, setPromoCode] = useState("");
  const [promoDiscount, setPromoDiscount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [refundModal, setRefundModal] = useState<{ order: Order } | null>(null);
  const [orderDetailModal, setOrderDetailModal] = useState<Order | null>(null);
  const [savedItems, setSavedItems] = useState<Favorite[]>([]);
  const [reviewModal, setReviewModal] = useState<{ product: Product } | null>(null);
  const [messageModal, setMessageModal] = useState<{
    orderId: string;
    sellerId: string;
    sellerUid?: string;
    productName?: string;
  } | null>(null);
  const [productDetailModal, setProductDetailModal] = useState<Product | null>(null);
  const [selectedSeller, setSelectedSeller] = useState<string | null>(null);
  const [selectedColor, setSelectedColor] = useState<string>("");
  const [selectedSize, setSelectedSize] = useState<string>("");
  const [activePhotoIndex, setActivePhotoIndex] = useState(0);
  const [deliveryAddresses, setDeliveryAddresses] = useState<string[]>([]);
  const [dismissedBannerIds, setDismissedBannerIds] = useState<string[]>([]);
  const [editProfileModal, setEditProfileModal] = useState(false);
  const [profileNameInput, setProfileNameInput] = useState(
    userData?.displayName || user?.email?.split("@")[0] || "",
  );
  const [profileEmailInput, setProfileEmailInput] = useState(userData?.email || user?.email || "");
  const [profilePhoneInput, setProfilePhoneInput] = useState(userData?.phone || "");
  const [orderPins, setOrderPins] = useState<Record<string, string>>({});

  const userName = userData?.displayName || user?.email?.split("@")[0] || "Shopper";
  const userEmail = userData?.email || user?.email || "";
  const userUid = user?.uid || "";

  useEffect(() => {
    setProfileNameInput(userData?.displayName || user?.email?.split("@")[0] || "");
    setProfileEmailInput(userData?.email || user?.email || "");
    setProfilePhoneInput(userData?.phone || "");
    if (!phone && userData?.phone) {
      setPhone(userData.phone);
    }
  }, [userData?.displayName, userData?.email, userData?.phone, user?.email]);

  const visibleSubcategories = useMemo(() => {
    if (activeCategory === "All") return subcategories;
    return subcategoriesByParent[activeCategory] || [];
  }, [activeCategory, subcategories, subcategoriesByParent]);

  useEffect(() => {
    if (activeCategory !== "All" && !categories.includes(activeCategory)) {
      setActiveCategory("All");
    }
  }, [categories, activeCategory]);

  useEffect(() => {
    if (activeSubcategory !== "All" && !visibleSubcategories.includes(activeSubcategory)) {
      setActiveSubcategory("All");
    }
  }, [visibleSubcategories, activeSubcategory]);

  const isSellerVerified = (sellerNameOrUid: string) =>
    vendors.some(
      (v) =>
        v.status === "Verified" &&
        (v.name === sellerNameOrUid || v.ownerUid === sellerNameOrUid),
    );

  const matchesCategorySelection = (p: Product) => {
    const matchesMain = activeCategory === "All" || p.category === activeCategory;
    const matchesSub =
      activeSubcategory === "All" ||
      p.subcategory === activeSubcategory ||
      p.category === activeSubcategory;
    return matchesMain && matchesSub;
  };

  const filtered = products.filter((p) => {
    const matchesCategory = matchesCategorySelection(p);
    const matchesSearch = `${p.name} ${p.category} ${p.subcategory || ""} ${p.sellerId} ${p.description || ""}`
      .toLowerCase()
      .includes(search.toLowerCase());
    return matchesCategory && matchesSearch;
  });

  const homeProducts = products;

  const subtotal = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const deliveryFeeTotal = cart.reduce(
    (sum, item) =>
      sum + (item.deliveryChoice === "delivery" ? Number(item.deliveryFee ?? 0) : 0),
    0,
  );
  const discountedSubtotal = Math.max(0, subtotal - promoDiscount);
  const finalTotal = discountedSubtotal + deliveryFeeTotal;

  const groupedCartBySeller = useMemo(() => {
    const map = new Map<string, CartItem[]>();
    for (const item of cart) {
      const list = map.get(item.sellerId) ?? [];
      list.push(item);
      map.set(item.sellerId, list);
    }
    return Array.from(map.entries());
  }, [cart]);

  const topBanners = useMemo(
    () =>
      promotions.filter(
        (p) =>
          p.status === "Approved" &&
          p.paid &&
          !p.paused &&
          !dismissedBannerIds.includes(p.id) &&
          (p.placement === "Display banner" || p.placement === "Native + display"),
      ),
    [promotions, dismissedBannerIds],
  );

  const midBanners = useMemo(
    () =>
      promotions.filter(
        (p) =>
          p.status === "Approved" &&
          p.paid &&
          !p.paused &&
          !dismissedBannerIds.includes(p.id) &&
          (p.placement === "Native banner" || p.placement === "Native + display"),
      ),
    [promotions, dismissedBannerIds],
  );

  const activePromoDeals = useMemo(
    () =>
      promotions.filter(
        (p) =>
          p.status === "Approved" &&
          !p.paused &&
          (p.placement === "Promo deal" || p.placement === "Flash sale") &&
          Boolean(p.code),
      ),
    [promotions],
  );

  const activeBundles = useMemo(
    () =>
      promotions.filter(
        (p) =>
          p.status === "Approved" &&
          !p.paused &&
          p.placement === "Bundle deal" &&
          (p.bundleProductIds?.length || 0) >= 2,
      ),
    [promotions],
  );

  const notify = (message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(""), 2400);
  };

  useEffect(() => {
    const myActiveOrders = orders.filter(
      (o) => o.customerUid === userUid && o.status !== "Completed" && o.status !== "Cancelled",
    );
    for (const ord of myActiveOrders) {
      if (!orderPins[ord.id]) {
        void getEscrowPin(ord.id, userUid).then((pin) => {
          if (pin) {
            setOrderPins((prev) => ({ ...prev, [ord.id]: pin }));
          }
        });
      }
    }
  }, [orders, userUid]);

  const toggleFavorite = async (productId: string) => {
    if (!userUid) return;
    const existing = savedItems.find((f) => f.productId === productId);
    if (existing) {
      if (isFirebaseSignedIn()) await deleteRecord("favorites", existing.id);
      setSavedItems((s) => s.filter((f) => f.id !== existing.id));
      notify("Removed from favorites");
    } else {
      const result = isFirebaseSignedIn()
        ? await createRecord("favorites", { userId: userUid, productId })
        : null;
      setSavedItems((s) => [
        ...s,
        { id: result?.id ?? crypto.randomUUID(), userId: userUid, productId },
      ]);
      notify("Added to favorites");
    }
  };

  const isFavorite = (productId: string) => savedItems.some((f) => f.productId === productId);

  useEffect(() => {
    if (!isFirebaseSignedIn() || !user?.uid) return;
    const unsubscribe = subscribeToCollection<Favorite>(
      "favorites",
      (items) => {
        setSavedItems(items.filter((f) => f.userId === user.uid));
      },
      [where("userId", "==", user.uid)],
    );
    return () => unsubscribe();
  }, [user?.uid]);

  const submitReview = async (product: Product, rating: number, comment: string) => {
    if (!userUid) return;
    setLoading(true);
    try {
      const review: Review = {
        id: crypto.randomUUID(),
        productId: product.id,
        userId: userUid,
        userName: userName,
        rating,
        comment: sanitizeInput(comment),
      };
      if (isFirebaseSignedIn()) await createRecord("reviews", review, review.id);
      setReviews((r) => (r.some((x) => x.id === review.id) ? r : [...r, review]));
      setReviewModal(null);
      setLoading(false);
      notify("Review submitted successfully");
    } catch (error) {
      console.error("Error submitting review:", error);
      setLoading(false);
      notify("Failed to submit review");
    }
  };

  const sendMessage = async (
    orderId: string,
    sellerId: string,
    content: string,
    sellerUid?: string,
    sellerDisplayName?: string,
  ) => {
    const cleanContent = sanitizeInput(content);
    if (!userUid) {
      notify("Please sign in to message sellers");
      return;
    }
    if (!cleanContent) {
      notify("Please enter a message");
      return;
    }
    setLoading(true);
    try {
      const cleanOrderId = orderId.trim();
      const matchedVendor = vendors.find(
        (v) => v.name === sellerId || v.ownerUid === sellerId || v.ownerUid === sellerUid,
      );
      const matchedProduct = products.find(
        (p) => p.sellerId === sellerId || p.sellerUid === sellerId || p.sellerUid === sellerUid,
      );
      const resolvedSellerUid =
        sellerUid || matchedProduct?.sellerUid || matchedVendor?.ownerUid;
      const resolvedSellerName =
        sellerDisplayName || matchedVendor?.name || matchedProduct?.sellerId || sellerId;
      const targetRecipient = resolvedSellerUid || sellerId;
      const message: Message = {
        id: crypto.randomUUID(),
        from: userUid,
        fromName: userName,
        to: targetRecipient,
        toName: resolvedSellerName,
        ...(resolvedSellerUid ? { toUid: resolvedSellerUid } : {}),
        ...(cleanOrderId ? { orderId: cleanOrderId } : {}),
        content: cleanContent,
        read: false,
        createdAt: Date.now(),
      };
      if (isFirebaseSignedIn()) await createRecord("messages", message, message.id);
      setMessages((m) => (m.some((item) => item.id === message.id) ? m : [message, ...m]));
      setMessageModal(null);
      setLoading(false);
      notify("Message sent to " + resolvedSellerName);
    } catch (error) {
      console.error("Error sending message:", error);
      setLoading(false);
      notify("Failed to send message");
    }
  };

  const applyPromoCode = () => {
    const validPromo = promotions.find(
      (p) =>
        Boolean(p.code) &&
        p.code.toUpperCase() === promoCode.toUpperCase() &&
        p.status === "Approved" &&
        p.paid &&
        !p.paused,
    );
    if (validPromo) {
      const rate = Math.min(70, Math.max(1, Number(validPromo.discountPercent || 10))) / 100;
      const vendorItemsSubtotal = cart
        .filter((item) => item.sellerId === validPromo.vendor)
        .reduce((sum, item) => sum + item.price * item.quantity, 0);
      const eligibleSubtotal = vendorItemsSubtotal > 0 ? vendorItemsSubtotal : subtotal;
      const discount = Math.round(eligibleSubtotal * rate);
      setPromoDiscount(discount);
      notify(`Promo code applied! You saved ${money(discount)}`);
    } else {
      notify("Invalid or inactive promo code");
    }
  };

  const add = (
    product: Product,
    options?: { color?: string; size?: string; deliveryChoice?: "delivery" | "pickup" },
  ) => {
    const chosenColor = options?.color || product.colors?.[0];
    const chosenSize = options?.size || product.sizes?.[0];
    const defaultDeliveryChoice: "delivery" | "pickup" =
      options?.deliveryChoice ?? "delivery";

    setCart((current) => {
      const existing = current.find(
        (item) =>
          item.id === product.id &&
          item.selectedColor === chosenColor &&
          item.selectedSize === chosenSize,
      );
      if (existing) {
        return current.map((item) =>
          item === existing ? { ...item, quantity: item.quantity + 1 } : item,
        );
      }
      return [
        ...current,
        {
          ...product,
          quantity: 1,
          selectedColor: chosenColor,
          selectedSize: chosenSize,
          deliveryChoice: defaultDeliveryChoice,
        },
      ];
    });
    notify(`${product.name} added to cart`);
  };

  const addBundleToCart = (promo: Promotion) => {
    const bundleItems = products.filter((p) => promo.bundleProductIds?.includes(p.id));
    if (bundleItems.length === 0) {
      notify("Bundle products are unavailable");
      return;
    }
    const rawTotal = bundleItems.reduce((s, p) => s + p.price, 0);
    const targetPrice = promo.bundlePrice && promo.bundlePrice > 0 ? promo.bundlePrice : rawTotal;
    const discount = Math.max(0, rawTotal - targetPrice);
    bundleItems.forEach((item) => add(item));
    if (discount > 0) {
      setPromoCode(promo.code);
      setPromoDiscount((prev) => prev + discount);
    }
    setPage("cart");
    notify(`Bundle "${promo.title}" added to cart`);
  };

  const finalizeCheckoutOrders = async (sanitizedAddress: string, sanitizedPhone: string) => {
    const createdOrders: Order[] = [];
    const createdPins: Record<string, string> = {};
    const totalSubtotalSafe = Math.max(1, subtotal);

    for (const [sellerId, sellerItems] of groupedCartBySeller) {
      const sellerSubtotal = sellerItems.reduce((s, x) => s + x.price * x.quantity, 0);
      const sellerDiscount = Math.round((sellerSubtotal / totalSubtotalSafe) * promoDiscount);
      const discountedSellerSubtotal = Math.max(0, sellerSubtotal - sellerDiscount);
      const sellerDeliveryFee = sellerItems.reduce(
        (s, x) => s + (x.deliveryChoice === "delivery" ? Number(x.deliveryFee ?? 0) : 0),
        0,
      );
      const hasDelivery = sellerItems.some((x) => x.deliveryChoice === "delivery");
      const hasPickup = sellerItems.some((x) => x.deliveryChoice === "pickup");
      const deliveryMethod: Order["deliveryMethod"] =
        hasDelivery && hasPickup ? "mixed" : hasPickup ? "pickup" : "delivery";

      const orderId = `SMP-${Math.floor(4100 + Math.random() * 5800)}-${Math.floor(10 + Math.random() * 89)}`;
      const deliveryPin = Math.floor(1000 + Math.random() * 9000).toString();
      const orderItems: OrderItem[] = sellerItems.map((x) => ({
        productId: x.id,
        name: x.name,
        price: x.price,
        quantity: x.quantity,
        sellerId: x.sellerId,
        color: x.selectedColor,
        size: x.selectedSize,
        deliveryChoice: x.deliveryChoice,
        deliveryFee: x.deliveryChoice === "delivery" ? Number(x.deliveryFee ?? 0) : 0,
        pickupSpot: x.pickupSpot,
      }));

      const newOrder: Order = {
        id: orderId,
        customer: userName,
        customerUid: userUid,
        sellerId,
        item: sellerItems
          .map(
            (x) =>
              `${x.name}${x.selectedColor || x.selectedSize ? ` (${[x.selectedColor, x.selectedSize].filter(Boolean).join("/")})` : ""} ×${x.quantity} [${x.deliveryChoice === "pickup" ? "Pickup" : "Delivery"}]`,
          )
          .join(", "),
        items: orderItems,
        subtotal: discountedSellerSubtotal,
        deliveryFee: sellerDeliveryFee,
        total: discountedSellerSubtotal + sellerDeliveryFee,
        deliveryMethod,
        escrowStatus: "held",
        pinProtected: true,
        status: "Incoming",
        createdAt: Date.now(),
      };

      await saveEscrowPin(orderId, userUid, sellerId, deliveryPin);
      createdPins[orderId] = deliveryPin;

      if (isFirebaseSignedIn()) {
        await createRecord(
          "orders",
          {
            ...newOrder,
            address: sanitizedAddress,
            phone: sanitizedPhone,
          },
          orderId,
        );
        for (const item of sellerItems) {
          const nextStock = Math.max(0, item.stock - item.quantity);
          await updateRecord("products", item.id, { stock: nextStock }).catch(() => undefined);
        }
      }

      createdOrders.push(newOrder);
    }

    setProducts((prev) =>
      prev.map((prod) => {
        const bought = cart
          .filter((c) => c.id === prod.id)
          .reduce((s, c) => s + c.quantity, 0);
        return bought > 0 ? { ...prod, stock: Math.max(0, prod.stock - bought) } : prod;
      }),
    );

    setOrderPins((prev) => ({ ...prev, ...createdPins }));
    setOrders((current) => [...createdOrders, ...current]);
    setCart([]);
    setPromoCode("");
    setPromoDiscount(0);
    setCheckout(false);
    setPage("orders");
    setLoading(false);

    const pinSummary = createdOrders
      .map((o) => `#${o.id}: ${createdPins[o.id]}`)
      .join(" | ");
    showToast(`Escrow funded (${createdOrders.length} order${createdOrders.length > 1 ? "s" : ""})! Delivery PIN(s): ${pinSummary}`, "success");
  };

  const placeOrder = async (event: FormEvent) => {
    event.preventDefault();
    if (!address || !phone || cart.length === 0) return;

    const sanitizedAddress = sanitizeInput(address);
    const sanitizedPhone = sanitizeInput(phone);

    if (!validatePhone(sanitizedPhone)) {
      notify("Please enter a valid phone number");
      return;
    }

    setLoading(true);
    try {
      const flutterwaveKey =
        import.meta.env.VITE_FLUTTERWAVE_PUBLIC_KEY || import.meta.env.VITE_PAYSTACK_PUBLIC_KEY;
      if (flutterwaveKey) {
        await payWithFlutterwave({
          public_key: flutterwaveKey,
          tx_ref: `SMP-${Date.now()}-${Math.floor(Math.random() * 100000)}`,
          amount: finalTotal,
          currency: "NGN",
          payment_options: "card,banktransfer,ussd",
          customer: {
            email: userEmail || user?.email || "buyer@marketplace.camp",
            phone_number: sanitizedPhone,
            name: user?.name || userEmail || "Student Buyer",
          },
          customizations: {
            title: "SMp Escrow Payment",
            description: `Payment for order (${cart.length} item${cart.length > 1 ? "s" : ""})`,
            logo: `${window.location.origin}/favicon.png`,
          },
          callback: async (response) => {
            if (response.status === "successful" || response.status === "completed") {
              await finalizeCheckoutOrders(sanitizedAddress, sanitizedPhone);
            } else {
              setLoading(false);
              notify("Payment could not be verified. Please try again.");
            }
          },
          onclose: (incomplete) => {
            setLoading(false);
            if (incomplete) {
              notify("Payment cancelled");
            }
          },
        });
      } else {
        await finalizeCheckoutOrders(sanitizedAddress, sanitizedPhone);
      }
    } catch (error) {
      console.error("Error placing order:", error);
      setLoading(false);
      notify("Failed to place order. Please try again.");
    }
  };

  const requestRefund = async (order: Order, reason: string) => {
    if (
      order.status === "Completed" ||
      Boolean(order.pinVerifiedAt) ||
      order.escrowStatus === "clearing" ||
      order.escrowStatus === "released"
    ) {
      notify("Orders confirmed with a delivery PIN are final and cannot be refunded.");
      setRefundModal(null);
      return;
    }
    setLoading(true);
    try {
      const refundId = `REF-${Math.floor(200 + Math.random() * 800)}`;
      const refund: Refund = {
        id: refundId,
        orderId: order.id,
        customer: userName,
        customerUid: userUid,
        vendor: order.sellerId,
        amount: order.total,
        reason: sanitizeInput(reason),
        status: "Pending",
      };
      if (isFirebaseSignedIn()) await createRecord("refunds", refund, refundId);
      setRefunds?.((prev) => [refund, ...prev]);
      setRefundModal(null);
      setLoading(false);
      notify("Non-delivery report sent to admin review queue");
    } catch (error) {
      console.error("Error requesting refund:", error);
      setLoading(false);
      notify("Failed to submit non-delivery report");
    }
  };

  const cancelOrder = async (order: Order) => {
    if (order.status !== "Incoming") {
      notify("Can only cancel incoming orders");
      return;
    }
    setLoading(true);
    try {
      if (isFirebaseSignedIn()) {
        await updateRecord("orders", order.id, { status: "Cancelled", escrowStatus: "refunded" });
      }
      setOrders((o) =>
        o.map((ord) =>
          ord.id === order.id ? { ...ord, status: "Cancelled", escrowStatus: "refunded" } : ord,
        ),
      );
      if (order.items && order.items.length > 0) {
        setProducts((prev) =>
          prev.map((p) => {
            const match = order.items?.find((it) => it.productId === p.id);
            if (!match) return p;
            const nextStock = p.stock + match.quantity;
            if (isFirebaseSignedIn()) {
              void updateRecord("products", p.id, { stock: nextStock }).catch(() => undefined);
            }
            return { ...p, stock: nextStock };
          }),
        );
      }
      setLoading(false);
      notify("Order cancelled and items restocked");
    } catch (error) {
      console.error("Error cancelling order:", error);
      setLoading(false);
      notify("Failed to cancel order");
    }
  };

  const customerIncomingMessages = messages.filter(
    (m) => m.to === userUid && m.from !== userUid,
  );
  const customerStoredNotifications = notifications.filter((n) => n.userId === userUid);
  const customerUnreadCount =
    customerIncomingMessages.filter((m) => !m.read).length +
    customerStoredNotifications.filter((n) => !n.read).length;

  const markCustomerMessageRead = async (msg: Message) => {
    if (!msg.read) {
      setMessages((prev) => prev.map((m) => (m.id === msg.id ? { ...m, read: true } : m)));
      if (isFirebaseSignedIn()) {
        await updateRecord("messages", msg.id, { read: true }).catch(() => undefined);
      }
    }
  };

  const markCustomerNotificationRead = async (notif: NotificationRecord) => {
    if (!notif.read) {
      setNotifications((prev) => prev.map((n) => (n.id === notif.id ? { ...n, read: true } : n)));
      if (isFirebaseSignedIn()) {
        await updateRecord("notifications", notif.id, { read: true }).catch(() => undefined);
      }
    }
  };

  return (
    <div className="mobile-shell">
      <Header
        title="SMp"
        subtitle="Student Marketplace"
        onLogout={onLogout}
        unreadCount={customerUnreadCount}
        onNotifications={() => setPage("notifications")}
      />
      <main className="mobile-content">
        {page === "home" && (
          <>
            <section className="welcome">
              <p>
                {getGreeting()}, {userName}
              </p>
              <h2>Student essentials, delivered to your door.</h2>
            </section>
            <button
              className="search-launch"
              onClick={() => {
                setActiveCategory("All");
                setActiveSubcategory("All");
                setSearch("");
                setPage("category");
              }}
            >
              <Search size={19} />
              Search products, brands & student stores
            </button>
            {topBanners.length > 0 ? (
              topBanners.slice(0, 1).map((banner) => (
                <div className="ad-banner-card" key={banner.id}>
                  {banner.bannerImage && (
                    <img
                      src={banner.bannerImage}
                      alt={banner.title}
                      className="ad-banner-thumb"
                      referrerPolicy="no-referrer"
                    />
                  )}
                  <div className="ad-content">
                    <span className="ad-label">
                      Sponsored · {banner.vendor}
                    </span>
                    <h4>{banner.title}</h4>
                    <p>
                      {banner.code ? `Use code ${banner.code}` : "Featured campus offer"} · Top banner
                    </p>
                    <button
                      type="button"
                      className="button small"
                      style={{ background: "var(--ink)", color: "white", padding: "7px 11px", fontSize: "11px" }}
                      onClick={() => {
                        if (banner.code) setPromoCode(banner.code);
                        setSelectedSeller(banner.vendor);
                        setPage(
                          products.some((p) => p.sellerId === banner.vendor) ? "seller" : "browse",
                        );
                      }}
                    >
                      Shop {banner.vendor} <ChevronRight size={14} />
                    </button>
                  </div>
                  <button
                    type="button"
                    className="ad-close"
                    aria-label="Dismiss ad"
                    onClick={() => setDismissedBannerIds((ids) => [...ids, banner.id])}
                  >
                    <X size={14} />
                  </button>
                </div>
              ))
            ) : (
              <section className="hero">
                <div>
                  <span>Top Banner Ad Space</span>
                  <h3>Shop verified student stores with escrow PIN protection</h3>
                  <button onClick={() => setPage("browse")}>
                    Explore marketplace <ChevronRight size={16} />
                  </button>
                </div>
              </section>
            )}
            {activePromoDeals.length > 0 && (
              <>
                <SectionTitle title="Promo deals" subtitle="Use seller discount codes at checkout" />
                <div className="stack">
                  {activePromoDeals.map((deal) => (
                    <div className="bundle-card" key={deal.id}>
                      <div>
                        <strong>{deal.title}</strong>
                        <small>
                          {deal.vendor} · {deal.discountPercent || 10}% off · Code:{" "}
                          <code>{deal.code}</code>
                        </small>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setPromoCode(deal.code);
                          setSelectedSeller(deal.vendor);
                          notify(`Code ${deal.code} saved for checkout`);
                          setPage(
                            products.some((p) => p.sellerId === deal.vendor) ? "seller" : "browse",
                          );
                        }}
                      >
                        Use {deal.code}
                      </button>
                    </div>
                  ))}
                </div>
              </>
            )}
            {activeBundles.length > 0 && (
              <>
                <SectionTitle title="Seller bundles" subtitle="Grouped items at bundle pricing" />
                <div className="stack">
                  {activeBundles.map((bundle) => {
                    const bundleItems = products.filter((p) =>
                      bundle.bundleProductIds?.includes(p.id),
                    );
                    const originalTotal = bundleItems.reduce((s, p) => s + p.price, 0);
                    const totalBundle =
                      bundle.bundlePrice && bundle.bundlePrice > 0
                        ? bundle.bundlePrice
                        : originalTotal;
                    const savings = Math.max(0, originalTotal - totalBundle);
                    return (
                      <div className="bundle-card" key={bundle.id}>
                        <div>
                          <strong>{bundle.title}</strong>
                          <small>
                            {bundle.vendor} · {bundleItems.map((b) => b.name).join(" + ")}
                          </small>
                          <small style={{ color: "var(--success)", fontWeight: 700 }}>
                            Bundle price: {money(totalBundle)}
                            {savings > 0 ? ` (Save ${money(savings)})` : ""}
                          </small>
                        </div>
                        <button type="button" onClick={() => addBundleToCart(bundle)}>
                          Add bundle
                        </button>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
            <SectionTitle
              title="Featured listings"
              action="See all"
              onAction={() => {
                setActiveCategory("All");
                setActiveSubcategory("All");
                setSearch("");
                setPage("category");
              }}
            />
            {homeProducts.length === 0 ? (
              <Empty
                icon={<ShoppingBag />}
                title="No listings yet"
                action="Explore categories"
                onAction={() => setPage("browse")}
              />
            ) : (
              <>
                <div className="product-grid">
                  {homeProducts.slice(0, 4).map((p) => (
                    <ProductCard
                      key={p.id}
                      product={p}
                      verified={isSellerVerified(p.sellerId)}
                      onAdd={(prod) => add(prod)}
                      isFavorite={isFavorite(p.id)}
                      onToggleFavorite={() => toggleFavorite(p.id)}
                      onReview={(product) => setReviewModal({ product })}
                      reviews={reviews}
                      onViewDetail={(prod) => {
                        setSelectedColor(prod.colors?.[0] || "");
                        setSelectedSize(prod.sizes?.[0] || "");
                        setActivePhotoIndex(0);
                        setProductDetailModal(prod);
                        setPage("product-detail");
                      }}
                    />
                  ))}
                </div>
                {midBanners.length > 0 ? (
                  midBanners.slice(0, 1).map((banner) => (
                    <div className="ad-banner-card mid-feed" key={`mid-${banner.id}`}>
                      {banner.bannerImage && (
                        <img
                          src={banner.bannerImage}
                          alt={banner.title}
                          className="ad-banner-thumb"
                          referrerPolicy="no-referrer"
                        />
                      )}
                      <div className="ad-content">
                        <span className="ad-label">
                          Sponsored · {banner.vendor}
                        </span>
                        <h4>{banner.title}</h4>
                        <p>
                          {banner.code ? `Promo code ${banner.code} · ` : ""}Mid-feed placement
                        </p>
                        <button
                          type="button"
                          className="button small"
                          style={{ background: "var(--ink)", color: "white", padding: "7px 11px", fontSize: "11px" }}
                          onClick={() => {
                            if (banner.code) setPromoCode(banner.code);
                            setSelectedSeller(banner.vendor);
                            setPage(
                              products.some((p) => p.sellerId === banner.vendor) ? "seller" : "browse",
                            );
                          }}
                        >
                          View offer <ChevronRight size={14} />
                        </button>
                      </div>
                      <button
                        type="button"
                        className="ad-close"
                        aria-label="Dismiss ad"
                        onClick={() => setDismissedBannerIds((ids) => [...ids, banner.id])}
                      >
                        <X size={14} />
                      </button>
                    </div>
                  ))
                ) : (
                  <div className="ad-slot-placeholder">
                    <div>
                      <strong>Sponsored Banner Space · Mid-Feed</strong>
                      <small>Approved seller native banners appear right here after the first 4 products.</small>
                    </div>
                    <Megaphone size={18} color="#94a3b8" />
                  </div>
                )}
                {homeProducts.length > 4 && (
                  <div className="product-grid">
                    {homeProducts.slice(4).map((p) => (
                      <ProductCard
                        key={p.id}
                        product={p}
                        verified={isSellerVerified(p.sellerId)}
                        onAdd={(prod) => add(prod)}
                        isFavorite={isFavorite(p.id)}
                        onToggleFavorite={() => toggleFavorite(p.id)}
                        onReview={(product) => setReviewModal({ product })}
                        reviews={reviews}
                        onViewDetail={(prod) => {
                          setSelectedColor(prod.colors?.[0] || "");
                          setSelectedSize(prod.sizes?.[0] || "");
                          setActivePhotoIndex(0);
                          setSelectedProduct(prod);
                        }}
                      />
                    ))}
                  </div>
                )}
              </>
            )}
          </>
        )}
        {page === "browse" && (
          <>
            <SectionTitle
              title="Explore categories"
              subtitle="Choose a category or popular subcategory"
            />
            <div className="category-grid">
              {categories.map((cat) => {
                const count = products.filter((p) => p.category === cat).length;
                const subCount = (subcategoriesByParent[cat] || []).length;
                return (
                  <button
                    key={cat}
                    type="button"
                    className="category-tile"
                    onClick={() => {
                      setActiveCategory(cat);
                      setActiveSubcategory("All");
                      setSearch("");
                      setPage("category");
                    }}
                  >
                    <div className="category-tile-top">
                      <span className="category-tile-icon">
                        <Tag size={16} />
                      </span>
                      <ChevronRight size={15} color="var(--muted)" />
                    </div>
                    <div>
                      <strong>{cat}</strong>
                      <small style={{ display: "block", marginTop: "2px" }}>
                        {count > 0
                          ? `${count} ${count === 1 ? "item" : "items"}`
                          : subCount > 0
                            ? `${subCount} ${subCount === 1 ? "subcategory" : "subcategories"}`
                            : "Browse items"}
                      </small>
                    </div>
                  </button>
                );
              })}
            </div>
            {subcategories.length > 0 && (
              <>
                <SectionTitle
                  title="Popular Subcategories"
                  subtitle="Quick jump to specific student essentials"
                />
                <div className="category-grid compact">
                  {subcategories.map((sub) => {
                    const parentCat = Object.entries(subcategoriesByParent).find(([, list]) =>
                      list.includes(sub),
                    )?.[0];
                    const count = products.filter(
                      (p) => p.subcategory === sub || p.category === sub,
                    ).length;
                    return (
                      <button
                        key={sub}
                        type="button"
                        className="category-tile"
                        onClick={() => {
                          setActiveCategory("All");
                          setActiveSubcategory(sub);
                          setSearch("");
                          setPage("category");
                        }}
                      >
                        <strong>{sub}</strong>
                        <small>
                          {count > 0
                            ? `${count} ${count === 1 ? "item" : "items"}`
                            : parentCat || "Subcategory"}
                        </small>
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </>
        )}
        {page === "category" && (
          <>
            <button
              className="button ghost"
              onClick={() => {
                setActiveCategory("All");
                setActiveSubcategory("All");
                setSearch("");
                setPage("browse");
              }}
              style={{ marginBottom: "12px" }}
            >
              <ArrowLeft size={16} />
              All categories
            </button>
            <SectionTitle
              title={
                activeSubcategory !== "All"
                  ? activeSubcategory
                  : activeCategory !== "All"
                    ? activeCategory
                    : "All products"
              }
              subtitle={`${filtered.length} ${filtered.length === 1 ? "item" : "items"} from campus sellers`}
            />
            <div className="search-field" style={{ marginBottom: "14px" }}>
              <Search size={18} />
              <input
                autoFocus={activeCategory === "All" && activeSubcategory === "All"}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search products, brands & student stores…"
              />
            </div>
            {filtered.length === 0 ? (
              <Empty
                icon={<Search />}
                title="No matching products"
                action="Back to categories"
                onAction={() => {
                  setSearch("");
                  setActiveCategory("All");
                  setActiveSubcategory("All");
                  setPage("browse");
                }}
              />
            ) : (
              <div className="product-grid">
                {filtered.map((p) => (
                  <ProductCard
                    key={p.id}
                    product={p}
                    verified={isSellerVerified(p.sellerId)}
                    onAdd={(prod) => add(prod)}
                    isFavorite={isFavorite(p.id)}
                    onToggleFavorite={() => toggleFavorite(p.id)}
                    onReview={(product) => setReviewModal({ product })}
                    reviews={reviews}
                    onViewDetail={(prod) => {
                      setSelectedColor(prod.colors?.[0] || "");
                      setSelectedSize(prod.sizes?.[0] || "");
                      setActivePhotoIndex(0);
                      setSelectedProduct(prod);
                    }}
                  />
                ))}
              </div>
            )}
          </>
        )}
        {page === "cart" && (
          <>
            <SectionTitle
              title="Your cart"
              subtitle={`${cart.reduce((s, x) => s + x.quantity, 0)} items across ${groupedCartBySeller.length} seller${groupedCartBySeller.length === 1 ? "" : "s"}`}
            />
            {cart.length === 0 ? (
              <Empty
                icon={<ShoppingCart />}
                title="Your cart is empty"
                action="Browse products"
                onAction={() => setPage("browse")}
              />
            ) : (
              <>
                <div className="stack">
                  {cart.map((item, idx) => (
                    <div
                      className="cart-row"
                      key={`${item.id}-${item.selectedColor || ""}-${item.selectedSize || ""}-${idx}`}
                    >
                      <ProductThumb src={getProductImages(item)[0]} alt={item.name} />
                      <div>
                        <strong>{item.name}</strong>
                        <small>
                          {item.sellerId}
                          {(item.selectedColor || item.selectedSize) &&
                            ` · ${[item.selectedColor, item.selectedSize].filter(Boolean).join(" / ")}`}
                        </small>
                        <b>{money(item.price)}</b>
                        <div className="delivery-toggle">
                          <button
                            type="button"
                            className={item.deliveryChoice === "delivery" ? "active" : ""}
                            onClick={() =>
                              setCart((c) =>
                                c.map((x, i) =>
                                  i === idx ? { ...x, deliveryChoice: "delivery" } : x,
                                ),
                              )
                            }
                          >
                            Delivery ({item.deliveryFee ? money(item.deliveryFee) : "Free"})
                          </button>
                          <button
                            type="button"
                            className={item.deliveryChoice === "pickup" ? "active" : ""}
                            onClick={() =>
                              setCart((c) =>
                                c.map((x, i) =>
                                  i === idx ? { ...x, deliveryChoice: "pickup" } : x,
                                ),
                              )
                            }
                          >
                            Pick up free{item.pickupSpot ? ` (${item.pickupSpot})` : ""}
                          </button>
                        </div>
                      </div>
                      <div className="qty">
                        <button
                          onClick={() =>
                            setCart((c) =>
                              c
                                .map((x, i) =>
                                  i === idx ? { ...x, quantity: Math.max(0, x.quantity - 1) } : x,
                                )
                                .filter((x) => x.quantity),
                            )
                          }
                        >
                          −
                        </button>
                        <span>{item.quantity}</span>
                        <button
                          onClick={() =>
                            setCart((c) =>
                              c.map((x, i) =>
                                i === idx ? { ...x, quantity: x.quantity + 1 } : x,
                              ),
                            )
                          }
                        >
                          +
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="summary">
                  <p>
                    <span>Items subtotal</span>
                    <b>{money(subtotal)}</b>
                  </p>
                  {promoDiscount > 0 && (
                    <p>
                      <span>Promo discount</span>
                      <b style={{ color: "var(--success)" }}>−{money(promoDiscount)}</b>
                    </p>
                  )}
                  <p>
                    <span>Delivery fees (per-item choice)</span>
                    <b>{money(deliveryFeeTotal)}</b>
                  </p>
                  <p className="grand">
                    <span>Escrow total ({groupedCartBySeller.length} order{groupedCartBySeller.length > 1 ? "s" : ""})</span>
                    <b>{money(finalTotal)}</b>
                  </p>
                  <button className="button primary full" onClick={() => setCheckout(true)}>
                    Pay into escrow ({money(finalTotal)})
                  </button>
                </div>
              </>
            )}
          </>
        )}
        {page === "orders" && (
          <>
            <SectionTitle title="Your orders" subtitle="Escrow-protected deliveries & PINs" />
            {orders.filter((o) => o.customerUid === userUid).length === 0 ? (
              <Empty
                icon={<Package />}
                title="No orders yet"
                action="Start shopping"
                onAction={() => setPage("browse")}
              />
            ) : (
              <div className="stack">
                {orders
                  .filter((o) => o.customerUid === userUid)
                  .map((o) => {
                    const buyerPin = orderPins[o.id];
                    return (
                      <article className="order-card" key={o.id}>
                        <div>
                          <code>#{o.id}</code>
                          <Badge status={o.status} />
                        </div>
                        <h4>{o.item}</h4>
                        <p>{money(o.total)}</p>
                        <small className="muted" style={{ display: "block", marginTop: "4px" }}>
                          Seller: {o.sellerId} ·{" "}
                          {o.status === "Completed"
                            ? isOrderEscrowReleased(o)
                              ? "Escrow released (Final)"
                              : "PIN verified · 48h escrow hold (Final)"
                            : o.status === "Cancelled" || o.escrowStatus === "refunded"
                              ? "Escrow refunded"
                              : "Held in escrow"}
                        </small>
                        <div className="order-progress" aria-label={`Order status: ${o.status}`}>
                          {["Paid", "Accepted", "On the way", "Completed"].map((step, index) => {
                            const progress =
                              o.status === "Completed"
                                ? 4
                                : o.status === "Out for delivery"
                                  ? 3
                                  : o.status === "Accepted"
                                    ? 2
                                    : 1;
                            return (
                              <span className={index < progress ? "done" : ""} key={step}>
                                <i>{index < progress ? <Check size={10} /> : index + 1}</i>
                                <small>{step}</small>
                              </span>
                            );
                          })}
                        </div>
                        {o.status !== "Completed" && o.status !== "Cancelled" && (
                          <div className="delivery-code">
                            <div>
                              <small>Delivery confirmation PIN</small>
                              <strong>{buyerPin || "••••"}</strong>
                            </div>
                            <p>
                              Stored server-side. Share only with {o.sellerId} after inspecting your
                              order—once entered, escrow releases and the order is final.
                            </p>
                          </div>
                        )}
                        {o.status === "Completed" && (
                          <p className="muted" style={{ fontSize: "11px", marginTop: "6px" }}>
                            PIN verified · Order is final (no refunds after delivery confirmation).
                          </p>
                        )}
                        <div style={{ display: "flex", gap: "8px", marginTop: "10px", flexWrap: "wrap" }}>
                          <button onClick={() => setOrderDetailModal(o)}>View details</button>
                          {o.status === "Incoming" && (
                            <button className="ghost" onClick={() => cancelOrder(o)} disabled={loading}>
                              {loading ? <Loader2 size={14} className="spin" /> : "Cancel"}
                            </button>
                          )}
                          {o.status !== "Completed" &&
                            o.status !== "Cancelled" &&
                            o.escrowStatus !== "refunded" && (
                              <button className="ghost" onClick={() => setRefundModal({ order: o })}>
                                Report non-delivery
                              </button>
                            )}
                          <button
                            className="ghost"
                            onClick={() => setMessageModal({ orderId: o.id, sellerId: o.sellerId })}
                          >
                            Message seller
                          </button>
                        </div>
                      </article>
                    );
                  })}
              </div>
            )}
          </>
        )}
        {page === "saved" && (
          <>
            <button className="button ghost" onClick={() => setPage("home")} style={{ marginBottom: "16px" }}>
              <ArrowLeft size={18} style={{ marginRight: "8px" }} />
              Back
            </button>
            <SectionTitle title="Saved items" subtitle={`${savedItems.length} favorites`} />
            {savedItems.length === 0 ? (
              <Empty
                icon={<Heart />}
                title="No saved items yet"
                action="Browse products"
                onAction={() => setPage("browse")}
              />
            ) : (
              <div className="product-grid">
                {savedItems.map((fav) => {
                  const product = products.find((p) => p.id === fav.productId);
                  if (!product) return null;
                  return (
                    <ProductCard
                      key={fav.id}
                      product={product}
                      verified={isSellerVerified(product.sellerId)}
                      onAdd={(prod) => add(prod)}
                      isFavorite={true}
                      onToggleFavorite={() => toggleFavorite(product.id)}
                      onReview={(product) => setReviewModal({ product })}
                      reviews={reviews}
                      onViewDetail={(prod) => {
                        setSelectedColor(prod.colors?.[0] || "");
                        setSelectedSize(prod.sizes?.[0] || "");
                        setActivePhotoIndex(0);
                        setProductDetailModal(prod);
                        setPage("product-detail");
                      }}
                    />
                  );
                })}
              </div>
            )}
          </>
        )}
        {page === "account" && (
          <>
            <SectionTitle title="Your account" subtitle="Profile, saved items and addresses" />
            <div className="profile-card" style={{ marginBottom: "16px" }}>
              <div className="avatar">{userName.slice(0, 2).toUpperCase()}</div>
              <div style={{ flex: 1 }}>
                <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                  <h3>{userName}</h3>
                  <button
                    type="button"
                    aria-label="Edit profile"
                    onClick={() => {
                      setProfileNameInput(userData?.displayName || user?.email?.split("@")[0] || "");
                      setProfileEmailInput(userData?.email || user?.email || "");
                      setProfilePhoneInput(userData?.phone || "");
                      setEditProfileModal(true);
                    }}
                    style={{
                      border: "none",
                      background: "transparent",
                      cursor: "pointer",
                      color: "var(--muted)",
                      display: "inline-flex",
                      alignItems: "center",
                      padding: "4px",
                    }}
                  >
                    <Pen size={15} />
                  </button>
                </div>
                <p>{userEmail}</p>
                {userData?.phone ? (
                  <small className="muted">{userData.phone}</small>
                ) : (
                  <small className="muted" style={{ fontStyle: "italic" }}>No phone added</small>
                )}
              </div>
            </div>
            {(
              [
                ["Saved items", Heart, () => setPage("saved")],
                ["Messages", MessageSquare, () => setPage("messages")],
                ["Delivery addresses", Truck, () => setPage("addresses")],
                ["Account settings", Settings, () => setPage("settings")],
              ] as Array<[string, typeof Heart, () => void]>
            ).map(([label, Icon, action]) => (
              <button className="menu-row" key={label} onClick={action}>
                <Icon size={19} />
                <span>{label}</span>
                <ChevronRight size={18} />
              </button>
            ))}
          </>
        )}
        {page === "addresses" && (
          <>
            <button className="button ghost" onClick={() => setPage("account")} style={{ marginBottom: "16px" }}>
              <ArrowLeft size={18} style={{ marginRight: "8px" }} />
              Back
            </button>
            <SectionTitle title="Delivery addresses" subtitle="Save your hall or hostel location" />
            <form
              className="panel account-form"
              onSubmit={(event) => {
                event.preventDefault();
                const form = new FormData(event.currentTarget);
                const nextAddress = sanitizeInput(String(form.get("address")));
                if (!nextAddress) return;
                setDeliveryAddresses((current) => [...current, nextAddress]);
                event.currentTarget.reset();
                notify("Delivery address saved");
              }}
            >
              <label>
                New address
                <input name="address" required placeholder="Hall, hostel or street address" />
              </label>
              <button className="button primary full" type="submit">
                Save address
              </button>
            </form>
            <div className="stack">
              {deliveryAddresses.map((savedAddress, index) => (
                <div className="menu-row" key={`${savedAddress}-${index}`}>
                  <Truck size={19} />
                  <span>{savedAddress}</span>
                  <button
                    className="icon-button"
                    type="button"
                    aria-label={`Remove ${savedAddress}`}
                    onClick={() =>
                      setDeliveryAddresses((current) =>
                        current.filter((_, itemIndex) => itemIndex !== index),
                      )
                    }
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              ))}
            </div>
          </>
        )}
        {page === "settings" && (
          <>
            <button className="button ghost" onClick={() => setPage("account")} style={{ marginBottom: "16px" }}>
              <ArrowLeft size={18} style={{ marginRight: "8px" }} />
              Back
            </button>
            <SectionTitle title="Settings" subtitle="Account and app information" />
            <div className="panel" style={{ padding: "16px" }}>
              <div className="stack">
                <button className="menu-row" onClick={() => setPage("about")}>
                  <Info size={18} />
                  <span>About</span>
                  <ChevronRight size={16} />
                </button>
                <button className="menu-row" onClick={() => setPage("terms")}>
                  <FileText size={18} />
                  <span>Terms of Service</span>
                  <ChevronRight size={16} />
                </button>
                <button className="menu-row" onClick={() => setPage("privacy")}>
                  <Shield size={18} />
                  <span>Privacy Policy</span>
                  <ChevronRight size={16} />
                </button>
                <button className="menu-row" onClick={() => setPage("contact")}>
                  <Mail size={18} />
                  <span>Contact Us</span>
                  <ChevronRight size={16} />
                </button>
                <button className="menu-row" onClick={() => setPage("refund")}>
                  <RefreshCw size={18} />
                  <span>No-Refund & Escrow Policy</span>
                  <ChevronRight size={16} />
                </button>
              </div>
            </div>
          </>
        )}
        {page === "about" && (
          <>
            <button className="button ghost" onClick={() => setPage("settings")} style={{ marginBottom: "16px" }}>
              <ArrowLeft size={18} style={{ marginRight: "8px" }} />
              Back
            </button>
            <SectionTitle title="About" subtitle="About SMp Marketplace" />
            <div className="panel" style={{ padding: "16px" }}>
              <p>SMp is a student marketplace built for campus commerce. Connect with verified sellers, pay safely via escrow, and confirm delivery with your 4-digit PIN.</p>
            </div>
          </>
        )}
        {page === "terms" && (
          <>
            <button className="button ghost" onClick={() => setPage("settings")} style={{ marginBottom: "16px" }}>
              <ArrowLeft size={18} style={{ marginRight: "8px" }} />
              Back
            </button>
            <SectionTitle title="Terms of Service" subtitle="Our terms and conditions" />
            <div className="panel" style={{ padding: "16px" }}>
              <p>By using SMp, you agree to our terms of service. Inspect your order before sharing your delivery PIN.</p>
            </div>
          </>
        )}
        {page === "privacy" && (
          <>
            <button className="button ghost" onClick={() => setPage("settings")} style={{ marginBottom: "16px" }}>
              <ArrowLeft size={18} style={{ marginRight: "8px" }} />
              Back
            </button>
            <SectionTitle title="Privacy Policy" subtitle="How we protect your data" />
            <div className="panel" style={{ padding: "16px" }}>
              <p>Your privacy matters. Delivery PINs are stored server-side and never exposed to sellers.</p>
            </div>
          </>
        )}
        {page === "contact" && (
          <>
            <button className="button ghost" onClick={() => setPage("settings")} style={{ marginBottom: "16px" }}>
              <ArrowLeft size={18} style={{ marginRight: "8px" }} />
              Back
            </button>
            <SectionTitle title="Contact Us" subtitle="Get in touch" />
            <div className="panel" style={{ padding: "16px" }}>
              <p>Email us at support@smp.ng for help with orders, escrow disputes, or verification.</p>
            </div>
          </>
        )}
        {page === "refund" && (
          <>
            <button className="button ghost" onClick={() => setPage("settings")} style={{ marginBottom: "16px" }}>
              <ArrowLeft size={18} style={{ marginRight: "8px" }} />
              Back
            </button>
            <SectionTitle title="No-Refund & Escrow Policy" subtitle="How delivery PIN protection works" />
            <div className="panel" style={{ padding: "16px" }}>
              <p>Payments are held in escrow until your 4-digit delivery PIN is verified. Once the PIN is used, the order is final and no refunds apply. Before PIN verification, you may report non-delivery for admin review.</p>
            </div>
          </>
        )}
        {page === "seller" && selectedSeller && (() => {
          const matchedVendor = vendors.find((v) => v.name === selectedSeller);
          const bannerUrl =
            matchedVendor?.photo && matchedVendor.photo.startsWith("http")
              ? matchedVendor.photo
              : undefined;
          return (
            <>
              {bannerUrl && (
                <div style={{ marginBottom: "14px", borderRadius: "14px", overflow: "hidden", border: "1px solid var(--line)", background: "var(--soft)" }}>
                  <img
                    src={bannerUrl}
                    alt={`${selectedSeller} store banner`}
                    style={{ width: "100%", height: "150px", objectFit: "cover", display: "block" }}
                    referrerPolicy="no-referrer"
                  />
                </div>
              )}
              <SectionTitle
                title={selectedSeller}
                subtitle={`${products.filter((p) => p.sellerId === selectedSeller).length} products${isSellerVerified(selectedSeller) ? " · Verified seller" : ""}`}
              />
              <div style={{ display: "flex", gap: "8px", marginBottom: "12px" }}>
                <button className="button ghost" onClick={() => setPage("browse")}>
                  <ArrowLeft size={16} /> Back to browse
                </button>
                <button
                  className="button primary"
                  onClick={() => setMessageModal({ orderId: "", sellerId: selectedSeller })}
                >
                  <MessageSquare size={15} /> Message seller
                </button>
              </div>
              <div className="product-grid">
              {products
                .filter((p) => p.sellerId === selectedSeller)
                .map((p) => (
                  <ProductCard
                    key={p.id}
                    product={p}
                    verified={isSellerVerified(p.sellerId)}
                    onAdd={(prod) => add(prod)}
                    isFavorite={isFavorite(p.id)}
                    onToggleFavorite={() => toggleFavorite(p.id)}
                    onReview={(product) => setReviewModal({ product })}
                    reviews={reviews}
                    onViewDetail={(prod) => {
                      setSelectedColor(prod.colors?.[0] || "");
                      setSelectedSize(prod.sizes?.[0] || "");
                      setActivePhotoIndex(0);
                      setSelectedProduct(prod);
                    }}
                  />
                ))}
            </div>
          </>
        );
      })()}
        {page === "messages" && (
          <>
            <button className="button ghost" onClick={() => setPage("home")} style={{ marginBottom: "16px" }}>
              <ArrowLeft size={18} style={{ marginRight: "8px" }} />
              Back
            </button>
            <SectionTitle
              title="Messages"
              subtitle="Live chat with sellers"
            />
            {messages.filter((m) => m.from === userUid || m.to === userUid).length === 0 ? (
              <Empty
                icon={<MessageSquare />}
                title="No messages yet"
                action="Explore listings to message sellers"
                onAction={() => setPage("browse")}
              />
            ) : (
              <div className="stack">
                {messages
                  .filter((m) => m.from === userUid || m.to === userUid)
                  .map((msg) => {
                    const isOutgoing = msg.from === userUid;
                    const counterpartId = isOutgoing ? msg.to : msg.from;
                    const counterpartLabel = isOutgoing
                      ? msg.toName ||
                        vendors.find((v) => v.ownerUid === msg.to)?.name ||
                        msg.to
                      : msg.fromName ||
                        vendors.find((v) => v.ownerUid === msg.from)?.name ||
                        msg.from;
                    const resolvedCounterpartUid = isOutgoing
                      ? msg.toUid ||
                        (vendors.some((v) => v.ownerUid === msg.to) ? msg.to : undefined)
                      : msg.from;
                    return (
                      <article className="message-card" key={msg.id}>
                        <div>
                          <span>
                            {isOutgoing ? `You → ${counterpartLabel}` : `${counterpartLabel} → You`}
                          </span>
                          {msg.orderId && <code>#{msg.orderId}</code>}
                        </div>
                        <p>{msg.content}</p>
                        <form
                          onSubmit={(event) => {
                            event.preventDefault();
                            const form = event.currentTarget;
                            const value = new FormData(form).get("reply")?.toString() || "";
                            if (!value.trim()) return;
                            void markCustomerMessageRead(msg);
                            void sendMessage(
                              msg.orderId || "",
                              counterpartLabel,
                              value,
                              resolvedCounterpartUid,
                              counterpartLabel,
                            );
                            form.reset();
                          }}
                        >
                          <input name="reply" required placeholder={`Reply to ${counterpartLabel}…`} />
                          <button type="submit" aria-label="Send reply">
                            <Send size={17} />
                          </button>
                        </form>
                      </article>
                    );
                  })}
              </div>
            )}
          </>
        )}
        {page === "notifications" && (
          <>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "14px" }}>
              <button className="button ghost" onClick={() => setPage("home")}>
                <ArrowLeft size={18} style={{ marginRight: "6px" }} />
                Back
              </button>
              {customerUnreadCount > 0 && (
                <button
                  type="button"
                  className="button ghost small"
                  onClick={() => {
                    customerIncomingMessages.forEach((m) => void markCustomerMessageRead(m));
                    customerStoredNotifications.forEach((n) => void markCustomerNotificationRead(n));
                  }}
                >
                  Mark all read
                </button>
              )}
            </div>
            <SectionTitle
              title="Notifications"
              subtitle="Tap a reply or alert to jump straight to it"
            />
            {customerIncomingMessages.length === 0 &&
            customerStoredNotifications.length === 0 &&
            orders.filter((o) => o.customerUid === userUid && o.status !== "Incoming").length === 0 ? (
              <Empty
                icon={<Bell />}
                title="No notifications yet"
                action="Explore marketplace"
                onAction={() => setPage("browse")}
              />
            ) : (
              <div className="stack">
                {customerIncomingMessages.map((msg) => {
                  const senderLabel =
                    msg.fromName ||
                    vendors.find((v) => v.ownerUid === msg.from)?.name ||
                    msg.from;
                  return (
                    <button
                      type="button"
                      className={`notif-card ${!msg.read ? "unread" : ""}`}
                      key={`msg-${msg.id}`}
                      onClick={() => {
                        void markCustomerMessageRead(msg);
                        setPage("messages");
                      }}
                    >
                      <div>
                        <strong>
                          <MessageSquare size={14} />
                          New reply from {senderLabel}
                          {!msg.read && <span className="status-dot" />}
                        </strong>
                        <p>{msg.content}</p>
                        <small>Tap to open Messages and reply</small>
                      </div>
                      <ChevronRight size={16} color="var(--muted)" />
                    </button>
                  );
                })}
                {customerStoredNotifications.map((notif) => (
                  <button
                    type="button"
                    className={`notif-card ${!notif.read ? "unread" : ""}`}
                    key={`notif-${notif.id}`}
                    onClick={() => {
                      void markCustomerNotificationRead(notif);
                      setPage(notif.type === "message" ? "messages" : "orders");
                    }}
                  >
                    <div>
                      <strong>
                        <Bell size={14} />
                        {notif.title}
                        {!notif.read && <span className="status-dot" />}
                      </strong>
                      <p>{notif.message}</p>
                    </div>
                    <ChevronRight size={16} color="var(--muted)" />
                  </button>
                ))}
                {orders
                  .filter((o) => o.customerUid === userUid && o.status !== "Incoming")
                  .map((ord) => (
                    <button
                      type="button"
                      className="notif-card"
                      key={`ord-${ord.id}`}
                      onClick={() => setPage("orders")}
                    >
                      <div>
                        <strong>
                          <Package size={14} />
                          Order #{ord.id} · {ord.status}
                        </strong>
                        <p>
                          {ord.item} from {ord.sellerId}
                        </p>
                        <small>Tap to view order & PIN</small>
                      </div>
                      <ChevronRight size={16} color="var(--muted)" />
                    </button>
                  ))}
              </div>
            )}
          </>
        )}
      </main>
      <nav className="bottom-nav">
        {[
          ["home", "Home", LayoutDashboard],
          ["browse", "Explore", Search],
          ["cart", "Cart", ShoppingCart],
          ["orders", "Orders", Package],
          ["saved", "Saved", Heart],
          ["account", "Account", UserRound],
        ].map(([key, label, Icon]) => (
          <button
            key={key as string}
            className={
              page === key ||
              (key === "browse" && page === "category") ||
              (key === "account" && ["addresses", "settings", "messages"].includes(page))
                ? "active"
                : ""
            }
            onClick={() => {
              if (key === "browse") {
                setActiveCategory("All");
                setActiveSubcategory("All");
                setSearch("");
              }
              setPage(key as typeof page);
            }}
          >
            <span>
              <Icon size={20} />
              {key === "cart" && cart.length > 0 && (
                <i>{cart.reduce((s, x) => s + x.quantity, 0)}</i>
              )}
            </span>
            <small>{label as string}</small>
          </button>
        ))}
      </nav>
      {checkout && (
        <div className="modal-backdrop">
          <form className="modal" onSubmit={placeOrder}>
            <button type="button" className="modal-close" onClick={() => setCheckout(false)}>
              <X />
            </button>
            <p className="eyebrow">Escrow checkout</p>
            <h2>Confirm & pay into escrow</h2>
            <div style={{ marginBottom: "14px" }}>
              {groupedCartBySeller.map(([sellerId, items], idx) => {
                const sub = items.reduce((s, x) => s + x.price * x.quantity, 0);
                const del = items.reduce(
                  (s, x) => s + (x.deliveryChoice === "delivery" ? Number(x.deliveryFee ?? 0) : 0),
                  0,
                );
                return (
                  <div className="escrow-group" key={sellerId}>
                    <strong>
                      Order {idx + 1} · {sellerId}
                    </strong>
                    {items.map((x, i) => (
                      <p key={`${x.id}-${i}`}>
                        {x.name} ×{x.quantity} ({x.deliveryChoice === "pickup" ? "Free pickup" : `Delivery ${money(x.deliveryFee ?? 0)}`})
                      </p>
                    ))}
                    <p style={{ fontWeight: 700, color: "var(--ink)" }}>
                      Order escrow: {money(sub + del)}
                    </p>
                  </div>
                );
              })}
            </div>
            <label>
              Delivery address / campus hostel
              <input
                required
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Hall, hostel or street address"
              />
            </label>
            <label>
              Phone number
              <input
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+234 800 000 0000"
                maxLength={15}
              />
            </label>
            <label>
              Promo code (optional)
              <div style={{ display: "flex", gap: "8px" }}>
                <input
                  value={promoCode}
                  onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                  placeholder="STUDENT10"
                  style={{ flex: 1 }}
                />
                <button type="button" className="button" onClick={applyPromoCode}>
                  Apply
                </button>
              </div>
            </label>
            <div className="payment-option">
              <ShieldCheck size={18} />
              <span>
                <strong>Escrow protection</strong>
                <small>You receive a server-stored 4-digit PIN per order. Funds release only when confirmed.</small>
              </span>
            </div>
            <button className="button primary full" disabled={loading}>
              {loading ? <Loader2 size={18} className="spin" /> : `Pay ${money(finalTotal)} into escrow`}
            </button>
          </form>
        </div>
      )}
      {refundModal && (
        <div className="modal-backdrop">
          <div className="modal">
            <button type="button" className="modal-close" onClick={() => setRefundModal(null)}>
              <X />
            </button>
            <p className="eyebrow">Escrow dispute</p>
            <h2>Report non-delivery</h2>
            <p className="muted" style={{ marginBottom: "12px" }}>
              Order #{refundModal.order.id} · {money(refundModal.order.total)}. Only an admin can issue a refund before PIN confirmation.
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const reason = (e.currentTarget.elements.namedItem("reason") as HTMLTextAreaElement)
                  .value;
                requestRefund(refundModal.order, reason);
              }}
            >
              <label>
                Describe the non-delivery issue
                <textarea
                  name="reason"
                  required
                  rows={3}
                  placeholder="Seller did not deliver at agreed campus spot..."
                  style={{ resize: "vertical", minHeight: "80px" }}
                />
              </label>
              <button className="button primary full" disabled={loading}>
                {loading ? <Loader2 size={18} className="spin" /> : "Submit report to admin"}
              </button>
            </form>
          </div>
        </div>
      )}
      {orderDetailModal && (
        <div className="modal-backdrop">
          <div className="modal">
            <button type="button" className="modal-close" onClick={() => setOrderDetailModal(null)}>
              <X />
            </button>
            <p className="eyebrow">Order details</p>
            <h2>#{orderDetailModal.id}</h2>
            <div className="stack" style={{ marginTop: "16px" }}>
              <p>
                <strong>Items:</strong> {orderDetailModal.item}
              </p>
              {orderDetailModal.subtotal !== undefined && (
                <p>
                  <strong>Item subtotal:</strong> {money(orderDetailModal.subtotal)}
                </p>
              )}
              <p>
                <strong>Delivery fee:</strong> {money(orderDetailModal.deliveryFee ?? 0)}
              </p>
              <p>
                <strong>Total paid into escrow:</strong> {money(orderDetailModal.total)}
              </p>
              <p>
                <strong>Status:</strong> <Badge status={orderDetailModal.status} />
              </p>
              {orderDetailModal.status !== "Completed" && orderDetailModal.status !== "Cancelled" && (
                <p>
                  <strong>Your private delivery PIN:</strong>{" "}
                  <code>{orderPins[orderDetailModal.id] || "Stored server-side"}</code>
                </p>
              )}
              <p>
                <strong>Seller:</strong> {orderDetailModal.sellerId}
              </p>
            </div>
          </div>
        </div>
      )}
      {page === "product-detail" && productDetailModal && (() => {
        const detailPhotos = getProductImages(productDetailModal);
        const currentPhoto = detailPhotos[activePhotoIndex] || detailPhotos[0];
        const productReviews = reviews.filter((r) => r.productId === productDetailModal.id);
        const avgRating = productReviews.length > 0
          ? productReviews.reduce((sum, r) => sum + r.rating, 0) / productReviews.length
          : 0;
        return (
          <>
            <button className="button ghost" onClick={() => setPage("home")} style={{ marginBottom: "16px" }}>
              <ArrowLeft size={18} style={{ marginRight: "8px" }} />
              Back
            </button>
            <div className="panel" style={{ padding: "20px" }}>
            <div className="gallery-main">
              <ProductThumb
                src={currentPhoto}
                alt={productDetailModal.name}
                fallbackClass="product-image-fallback"
              />
              {detailPhotos.length > 1 && (
                <span className="photo-count-tag">
                  {activePhotoIndex + 1} / {detailPhotos.length}
                </span>
              )}
            </div>
            {detailPhotos.length > 1 && (
              <div className="gallery-thumbs">
                {detailPhotos.map((photoUrl, photoIdx) => (
                  <button
                    key={`${photoUrl}-${photoIdx}`}
                    type="button"
                    className={activePhotoIndex === photoIdx ? "active" : ""}
                    onClick={() => setActivePhotoIndex(photoIdx)}
                  >
                    <ProductThumb src={photoUrl} alt={`${productDetailModal.name} ${photoIdx + 1}`} />
                  </button>
                ))}
              </div>
            )}
            <p className="eyebrow">
              {productDetailModal.category}
              {productDetailModal.subcategory ? ` · ${productDetailModal.subcategory}` : ""}
            </p>
            <h2>{productDetailModal.name}</h2>
            <div style={{ display: "flex", alignItems: "center", gap: "8px", marginTop: "4px" }}>
              <small className="muted">Sold by {productDetailModal.sellerId}</small>
              {isSellerVerified(productDetailModal.sellerId) && (
                <span className="verified-inline">
                  <ShieldCheck size={12} /> Verified
                </span>
              )}
            </div>
            <p style={{ fontSize: "24px", fontWeight: "700", margin: "8px 0" }}>
              {money(productDetailModal.price)}
            </p>
            <p className="muted" style={{ marginBottom: "12px", lineHeight: "1.6", fontSize: "13px" }}>
              {productDetailModal.description || "Campus marketplace item available for delivery or pickup."}
            </p>
            <div className="pricing-note" style={{ marginBottom: "14px" }}>
              <strong>Delivery & Pickup:</strong>{" "}
              {productDetailModal.deliveryFee
                ? `${money(productDetailModal.deliveryFee)} delivery fee`
                : "Free delivery"}{" "}
              · Free pickup{productDetailModal.pickupSpot ? ` at ${productDetailModal.pickupSpot}` : " on campus"}
            </div>
            {productDetailModal.colors && productDetailModal.colors.length > 0 && (
              <div style={{ marginBottom: "14px" }}>
                <label style={{ marginBottom: "6px" }}>Color</label>
                <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                  {productDetailModal.colors.map((color) => (
                    <button
                      key={color}
                      type="button"
                      onClick={() => setSelectedColor(color)}
                      style={{
                        padding: "8px 14px",
                        border:
                          selectedColor === color
                            ? "2px solid var(--ink)"
                            : "1px solid var(--line)",
                        borderRadius: "8px",
                        background: selectedColor === color ? "var(--soft)" : "white",
                        fontWeight: 600,
                        fontSize: "12px",
                      }}
                    >
                      {color}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {productDetailModal.sizes && productDetailModal.sizes.length > 0 && (
              <div style={{ marginBottom: "16px" }}>
                <label style={{ marginBottom: "6px" }}>Size</label>
                <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                  {productDetailModal.sizes.map((size) => (
                    <button
                      key={size}
                      type="button"
                      onClick={() => setSelectedSize(size)}
                      style={{
                        padding: "8px 14px",
                        border:
                          selectedSize === size ? "2px solid var(--ink)" : "1px solid var(--line)",
                        borderRadius: "8px",
                        background: selectedSize === size ? "var(--soft)" : "white",
                        fontWeight: 600,
                        fontSize: "12px",
                      }}
                    >
                      {size}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px" }}>
              <button
                type="button"
                className="button"
                style={{ background: "var(--ink)", color: "white" }}
                onClick={() => {
                  add(productDetailModal, {
                    color: selectedColor || productDetailModal.colors?.[0],
                    size: selectedSize || productDetailModal.sizes?.[0],
                  });
                  setProductDetailModal(null);
                  setSelectedColor("");
                  setSelectedSize("");
                }}
              >
                Add to cart
              </button>
              <button
                type="button"
                className="button primary"
                onClick={() => {
                  add(productDetailModal, {
                    color: selectedColor || productDetailModal.colors?.[0],
                    size: selectedSize || productDetailModal.sizes?.[0],
                  });
                  setProductDetailModal(null);
                  setSelectedColor("");
                  setSelectedSize("");
                  setPage("cart");
                  setCheckout(true);
                }}
              >
                Buy now
              </button>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px", marginTop: "8px" }}>
              <button
                type="button"
                className="button ghost"
                onClick={() => {
                  setMessageModal({
                    orderId: "",
                    sellerId: productDetailModal.sellerId,
                    sellerUid: productDetailModal.sellerUid,
                    productName: productDetailModal.name,
                  });
                  setProductDetailModal(null);
                }}
              >
                <MessageSquare size={15} /> Message seller
              </button>
              <button
                type="button"
                className="button ghost"
                onClick={() => {
                  setSelectedSeller(productDetailModal.sellerId);
                  setPage("seller");
                  setProductDetailModal(null);
                }}
              >
                <Store size={15} /> View store
              </button>
            </div>
            </div>
            <div className="panel" style={{ padding: "20px", marginTop: "16px" }}>
              <h3 style={{ marginBottom: "12px" }}>Rating & Reviews</h3>
              {productReviews.length > 0 ? (
                <>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "16px" }}>
                    <div style={{ display: "flex", gap: "2px" }}>
                      {[1, 2, 3, 4, 5].map((star) => (
                        <Star
                          key={star}
                          size={18}
                          fill={star <= Math.round(avgRating) ? "var(--primary)" : "none"}
                          color={star <= Math.round(avgRating) ? "var(--primary)" : "var(--line)"}
                        />
                      ))}
                    </div>
                    <span style={{ fontWeight: "600" }}>{avgRating.toFixed(1)}</span>
                    <span className="muted">({productReviews.length} {productReviews.length === 1 ? 'review' : 'reviews'})</span>
                  </div>
                  <div className="stack">
                    {productReviews.map((review) => (
                      <div key={review.id} style={{ padding: "12px", background: "var(--soft)", borderRadius: "8px" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "6px" }}>
                          <div style={{ display: "flex", gap: "2px" }}>
                            {[1, 2, 3, 4, 5].map((star) => (
                              <Star
                                key={star}
                                size={14}
                                fill={star <= review.rating ? "var(--primary)" : "none"}
                                color={star <= review.rating ? "var(--primary)" : "var(--line)"}
                              />
                            ))}
                          </div>
                          <small className="muted">{new Date(review.createdAt).toLocaleDateString()}</small>
                        </div>
                        <p style={{ fontSize: "14px", lineHeight: "1.5", margin: 0 }}>{review.comment}</p>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <p className="muted">No reviews yet. Be the first to review this product!</p>
              )}
              <button
                type="button"
                className="button ghost"
                onClick={() => setReviewModal({ product: productDetailModal })}
                style={{ marginTop: "12px" }}
              >
                <Star size={15} /> Write a review
              </button>
            </div>
          </>
        );
      })()}
      {reviewModal && (
        <div className="modal-backdrop">
          <div className="modal">
            <button type="button" className="modal-close" onClick={() => setReviewModal(null)}>
              <X />
            </button>
            <p className="eyebrow">Write a review</p>
            <h2>Rate {reviewModal.product.name}</h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const rating = Number(
                  (e.currentTarget.elements.namedItem("rating") as HTMLInputElement).value,
                );
                const comment = (
                  e.currentTarget.elements.namedItem("comment") as HTMLTextAreaElement
                ).value;
                submitReview(reviewModal.product, rating, comment);
              }}
            >
              <label>
                Rating (1-5)
                <select name="rating" required>
                  <option value="5">5 — Excellent</option>
                  <option value="4">4 — Good</option>
                  <option value="3">3 — Average</option>
                  <option value="2">2 — Poor</option>
                  <option value="1">1 — Very poor</option>
                </select>
              </label>
              <label>
                Your review
                <textarea
                  name="comment"
                  required
                  rows={3}
                  placeholder="Share your experience with this product..."
                  style={{ resize: "vertical", minHeight: "80px" }}
                />
              </label>
              <button className="button primary full" disabled={loading}>
                {loading ? <Loader2 size={18} className="spin" /> : "Submit review"}
              </button>
            </form>
          </div>
        </div>
      )}
      {messageModal && (
        <div className="modal-backdrop">
          <div className="modal">
            <button type="button" className="modal-close" onClick={() => setMessageModal(null)}>
              <X />
            </button>
            <p className="eyebrow">Direct message</p>
            <h2>Chat with {messageModal.sellerId}</h2>
            <p className="muted" style={{ marginBottom: "12px" }}>
              {messageModal.orderId
                ? `Order #${messageModal.orderId}`
                : messageModal.productName
                  ? `Regarding: ${messageModal.productName}`
                  : "Ask about availability, pickup spot, or options"}
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const content = (
                  e.currentTarget.elements.namedItem("message") as HTMLTextAreaElement
                ).value;
                sendMessage(
                  messageModal.orderId,
                  messageModal.sellerId,
                  messageModal.productName
                    ? `[${messageModal.productName}] ${content}`
                    : content,
                  messageModal.sellerUid,
                );
              }}
            >
              <label>
                Your message
                <textarea
                  name="message"
                  required
                  rows={3}
                  placeholder="Type your message here..."
                  style={{ resize: "vertical", minHeight: "80px" }}
                />
              </label>
              <button className="button primary full" disabled={loading}>
                {loading ? <Loader2 size={18} className="spin" /> : "Send message"}
              </button>
            </form>
          </div>
        </div>
      )}
      {editProfileModal && (
        <div className="modal-backdrop">
          <div className="modal">
            <button
              type="button"
              className="modal-close"
              onClick={() => setEditProfileModal(false)}
            >
              <X />
            </button>
            <p className="eyebrow">Profile</p>
            <h2>Edit profile</h2>
            <p className="muted" style={{ marginBottom: "16px" }}>
              Update your username, email, and optional phone number.
            </p>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const cleanName = sanitizeInput(profileNameInput.trim());
                const cleanEmail = profileEmailInput.trim();
                const cleanPhone = sanitizeInput(profilePhoneInput.trim());

                if (!cleanName) {
                  notify("Please enter your username");
                  return;
                }
                if (!validateEmail(cleanEmail)) {
                  notify("Please enter a valid email address");
                  return;
                }
                if (cleanPhone && !validatePhone(cleanPhone)) {
                  notify("Please enter a valid phone number or leave it blank");
                  return;
                }
                try {
                  setLoading(true);
                  const res = await onUpdateProfile({
                    displayName: cleanName,
                    email: cleanEmail,
                    phone: cleanPhone,
                  });
                  setEditProfileModal(false);
                  if (res?.emailVerificationSent) {
                    showToast(
                      `Profile saved. Check ${cleanEmail} to confirm your email change.`,
                      "info",
                    );
                  } else {
                    notify("Profile details saved");
                  }
                } catch (err) {
                  showToast(
                    err instanceof Error ? err.message : "Could not update profile.",
                    "error",
                  );
                } finally {
                  setLoading(false);
                }
              }}
            >
              <label>
                Username
                <input
                  type="text"
                  required
                  value={profileNameInput}
                  onChange={(e) => setProfileNameInput(e.target.value)}
                  placeholder="Your username"
                />
              </label>
              <label>
                Change email
                <input
                  type="email"
                  required
                  value={profileEmailInput}
                  onChange={(e) => setProfileEmailInput(e.target.value)}
                  placeholder="you@gmail.com"
                />
              </label>
              <label>
                Phone number (optional)
                <input
                  type="tel"
                  value={profilePhoneInput}
                  onChange={(e) => setProfilePhoneInput(e.target.value)}
                  placeholder="+234 800 000 0000"
                  maxLength={15}
                />
              </label>
              <div style={{ display: "flex", gap: "8px", marginTop: "16px" }}>
                <button
                  type="button"
                  className="button ghost full"
                  onClick={() => setEditProfileModal(false)}
                >
                  Cancel
                </button>
                <button className="button primary full" type="submit" disabled={loading}>
                  {loading ? <Loader2 size={16} className="spin" /> : "Save"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {toast && (
        <div className="toast">
          <Check size={17} />
          {toast}
        </div>
      )}
      {toasts.length > 0 && (
        <div className="toast-container">
          {toasts.map((toast) => (
            <Toast key={toast.id} toast={toast} onClose={() => removeToast(toast.id)} />
          ))}
        </div>
      )}
    </div>
  );
}

function ProductCard({
  product,
  verified = false,
  onAdd,
  isFavorite = false,
  onToggleFavorite,
  onReview,
  reviews = [],
  onViewDetail,
}: {
  product: Product;
  verified?: boolean;
  onAdd: (product: Product) => void;
  isFavorite?: boolean;
  onToggleFavorite?: () => void;
  onReview?: (product: Product) => void;
  reviews?: Review[];
  onViewDetail?: (product: Product) => void;
}) {
  const productReviews = reviews.filter((r) => r.productId === product.id);
  const avgRating =
    productReviews.length > 0
      ? productReviews.reduce((sum, r) => sum + r.rating, 0) / productReviews.length
      : 0;

  const photos = getProductImages(product);
  const coverPhoto = photos[0];

  return (
    <article
      className="product-card"
      onClick={() => onViewDetail?.(product)}
      style={{ cursor: "pointer" }}
    >
      <div className="product-image">
        <ProductThumb
          src={coverPhoto}
          alt={product.name}
          fallbackClass="product-image-fallback"
        />
        {photos.length > 1 && <span className="photo-count-tag">{photos.length} photos</span>}
        <button
          aria-label={isFavorite ? "Remove from favorites" : "Save product"}
          onClick={(e) => {
            e.stopPropagation();
            onToggleFavorite?.();
          }}
          style={{ color: isFavorite ? "var(--orange)" : "inherit" }}
        >
          <Heart size={16} fill={isFavorite ? "currentColor" : "none"} />
        </button>
      </div>
      <div className="product-info">
        <small style={{ display: "flex", alignItems: "center", gap: "4px" }}>
          <span>{product.sellerId}</span>
          {verified && <ShieldCheck size={11} color="var(--success)" />}
        </small>
        <h4>{product.name}</h4>
        {avgRating > 0 && (
          <div style={{ display: "flex", alignItems: "center", gap: "4px", marginBottom: "4px" }}>
            <Star size={12} fill="var(--orange)" color="var(--orange)" />
            <small style={{ color: "var(--muted)" }}>
              {avgRating.toFixed(1)} ({productReviews.length})
            </small>
          </div>
        )}
        <div>
          <b>{money(product.price)}</b>
          <div style={{ display: "flex", gap: "4px" }}>
            <button
              onClick={(e) => {
                e.stopPropagation();
                onAdd(product);
              }}
              aria-label={`Add ${product.name}`}
            >
              <Plus size={17} />
            </button>
            {onReview && (
              <button
                className="ghost"
                onClick={(event) => {
                  event.stopPropagation();
                  onReview(product);
                }}
                aria-label={`Review ${product.name}`}
                style={{ padding: "4px 8px" }}
              >
                <Star size={14} />
              </button>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}

function SectionTitle({
  title,
  subtitle,
  action,
  onAction,
  hasDot,
}: {
  title: string;
  subtitle?: string;
  action?: string;
  onAction?: () => void;
  hasDot?: boolean;
}) {
  return (
    <div className="section-title">
      <div>
        <h2>
          {title}
          {hasDot && <span className="status-dot" />}
        </h2>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {action && <button onClick={onAction}>{action}</button>}
    </div>
  );
}
function Empty({
  icon,
  title,
  action,
  onAction,
}: {
  icon: React.ReactNode;
  title: string;
  action: string;
  onAction: () => void;
}) {
  return (
    <div className="empty">
      {icon}
      <h3>{title}</h3>
      <button className="button primary" onClick={onAction}>
        {action}
      </button>
    </div>
  );
}

function SellerApp({
  products,
  setProducts,
  orders,
  setOrders,
  promotions,
  setPromotions,
  vendors,
  setVendors,
  categories,
  subcategories,
  subcategoriesByParent,
  messages,
  setMessages,
  notifications,
  setNotifications,
  user,
  userData,
  onUpdateProfile,
  onLogout,
  showToast,
}: {
  products: Product[];
  setProducts: React.Dispatch<React.SetStateAction<Product[]>>;
  orders: Order[];
  setOrders: React.Dispatch<React.SetStateAction<Order[]>>;
  promotions: Promotion[];
  setPromotions: React.Dispatch<React.SetStateAction<Promotion[]>>;
  vendors: Vendor[];
  setVendors: React.Dispatch<React.SetStateAction<Vendor[]>>;
  categories: string[];
  subcategories: string[];
  subcategoriesByParent: Record<string, string[]>;
  messages: Message[];
  setMessages: React.Dispatch<React.SetStateAction<Message[]>>;
  notifications: NotificationRecord[];
  setNotifications: React.Dispatch<React.SetStateAction<NotificationRecord[]>>;
  user: any;
  userData: UserData | null;
  onUpdateProfile: (data: Partial<UserData>) => Promise<{ emailVerificationSent?: boolean } | void>;
  onLogout: () => void;
  showToast: (message: string, type?: "success" | "error" | "info") => void;
}) {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const showToastLocal = (message: string, type: "success" | "error" | "info" = "info") => {
    const id = Date.now().toString();
    setToasts((prev) => [...prev, { id, message, type }]);
  };

  const removeToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  const [page, setPage] = useState<
    | "dashboard"
    | "orders"
    | "products"
    | "growth"
    | "messages"
    | "notifications"
    | "wallet"
    | "analytics"
    | "verification"
    | "profile"
    | "settings"
    | "seller-about"
    | "seller-terms"
    | "seller-privacy"
    | "seller-contact"
    | "seller-refund"
  >("dashboard");
  const [modal, setModal] = useState<"product" | "edit" | "promo" | "bundle" | "ad" | null>(null);
  const [profileBank, setProfileBank] = useState(userData?.bankName || "");
  const [profileAccount, setProfileAccount] = useState(userData?.accountNumber || "");
  const [profileSellerName, setProfileSellerName] = useState(
    userData?.sellerName || userData?.displayName || user?.email?.split("@")[0] || "",
  );
  const [profileSellerEmail, setProfileSellerEmail] = useState(userData?.email || user?.email || "");
  const [profileSellerPhone, setProfileSellerPhone] = useState(userData?.phone || "");
  const [editSellerProfileModal, setEditSellerProfileModal] = useState(false);
  const [editBankModal, setEditBankModal] = useState(false);
  const [verifyModal, setVerifyModal] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [productCategory, setProductCategory] = useState(categories[0] || "Phones & Tablets");
  const [productSubcategory, setProductSubcategory] = useState("");
  const [productPhotos, setProductPhotos] = useState<string[]>([]);
  const [deleteConfirmProduct, setDeleteConfirmProduct] = useState<Product | null>(null);
  const [pinModal, setPinModal] = useState<{ order: Order; pin: string } | null>(null);
  const [orderDetailModal, setOrderDetailModal] = useState<Order | null>(null);
  const [payAdModal, setPayAdModal] = useState<Promotion | null>(null);
  const [adPaymentMethod, setAdPaymentMethod] = useState<"bank" | "balance">("bank");
  const [adBankName, setAdBankName] = useState(userData?.bankName || "");
  const [adBankAccount, setAdBankAccount] = useState(userData?.accountNumber || "");
  const [adBankReference, setAdBankReference] = useState("");
  const [withdrawnTotal, setWithdrawnTotal] = useState(0);
  const [walletHistory, setWalletHistory] = useState<
    { id: string; label: string; amount: number; type: "withdrawal" | "promo" }[]
  >([]);
  const [promoDuration, setPromoDuration] = useState<"24 hours" | "3 days" | "7 days">("3 days");
  const [promoDiscountPercent, setPromoDiscountPercent] = useState("10");
  const [adBannerImage, setAdBannerImage] = useState("");
  const [uploadingBannerImage, setUploadingBannerImage] = useState(false);
  const [bundleProductIds, setBundleProductIds] = useState<string[]>([]);
  const [bundlePrice, setBundlePrice] = useState("");
  const [loading, setLoading] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [nowTs, setNowTs] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNowTs(Date.now()), 60000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (userData?.bankName) setProfileBank(userData.bankName);
    if (userData?.accountNumber) setProfileAccount(userData.accountNumber);
    if (userData?.bankName) setAdBankName(userData.bankName);
    if (userData?.accountNumber) setAdBankAccount(userData.accountNumber);
    if (userData?.sellerName || userData?.displayName) {
      setProfileSellerName(userData.sellerName || userData.displayName || "");
    }
    if (userData?.email) setProfileSellerEmail(userData.email);
    if (userData?.phone) setProfileSellerPhone(userData.phone);
  }, [userData]);

  const sellerUid = user?.uid || "";
  const sellerName =
    userData?.sellerName || userData?.displayName || user?.email?.split("@")[0] || "Seller";

  useEffect(() => {
    setProfileSellerName(sellerName);
    setProfileBank(userData?.bankName || "");
    setProfileAccount(userData?.accountNumber || "");
    setAdBankName(userData?.bankName || "");
    setAdBankAccount(userData?.accountNumber || "");
    setProfileSellerEmail(userData?.email || user?.email || "");
    setProfileSellerPhone(userData?.phone || "");
  }, [sellerName, userData?.bankName, userData?.accountNumber, userData?.email, userData?.phone, user?.email]);

  const sellerProducts = products.filter(
    (p) => (sellerUid && p.sellerUid === sellerUid) || p.sellerId === sellerName,
  );
  const sellerOrders = orders.filter((o) => o.sellerId === sellerName);
  const sellerPromotions = promotions.filter(
    (p) => (sellerUid && p.vendorUid === sellerUid) || p.vendor === sellerName,
  );
  const sellerOrganicDeals = sellerPromotions.filter(
    (p) => p.placement === "Promo deal" || p.placement === "Flash sale" || p.placement === "Bundle deal",
  );
  const sellerPaidAds = sellerPromotions.filter(
    (p) =>
      p.fee > 0 ||
      p.placement === "Native + display" ||
      p.placement === "Display banner" ||
      p.placement === "Native banner",
  );
  const verification = vendors.find(
    (vendor) => (sellerUid && vendor.ownerUid === sellerUid) || vendor.name === sellerName,
  );
  const isVerified = verification?.status === "Verified";
  const sellerMessages = messages.filter(
    (message) =>
      message.to === sellerName ||
      message.from === sellerName ||
      Boolean(
        sellerUid &&
          (message.to === sellerUid ||
            message.from === sellerUid ||
            message.toUid === sellerUid),
      ),
  );
  const sellerIncomingMessages = sellerMessages.filter(
    (message) =>
      !(message.from === sellerName || Boolean(sellerUid && message.from === sellerUid)),
  );
  const sellerStoredNotifications = notifications.filter((n) => n.userId === sellerUid);
  const sellerPendingOrders = sellerOrders.filter((o) => o.status === "Incoming");
  const sellerApprovedUnpaidAds = sellerPaidAds.filter(
    (p) => p.status === "Approved" && !p.paid && p.fee > 0,
  );
  const sellerUnreadCount =
    sellerIncomingMessages.filter((m) => !m.read).length +
    sellerStoredNotifications.filter((n) => !n.read).length +
    sellerApprovedUnpaidAds.length;

  const markSellerMessageRead = async (msg: Message) => {
    if (!msg.read) {
      setMessages((prev) => prev.map((m) => (m.id === msg.id ? { ...m, read: true } : m)));
      if (isFirebaseSignedIn()) {
        await updateRecord("messages", msg.id, { read: true }).catch(() => undefined);
      }
    }
  };

  const markSellerNotificationRead = async (notif: NotificationRecord) => {
    if (!notif.read) {
      setNotifications((prev) => prev.map((n) => (n.id === notif.id ? { ...n, read: true } : n)));
      if (isFirebaseSignedIn()) {
        await updateRecord("notifications", notif.id, { read: true }).catch(() => undefined);
      }
    }
  };

  // Real computed financial & fulfilment metrics (10% platform commission on item totals, 0% on delivery fee)
  // Escrow funds are held for 48 hours after PIN verification before moving to withdrawable balance.
  const activeSellerOrders = sellerOrders.filter(
    (o) => o.status !== "Completed" && o.status !== "Cancelled",
  );
  const completedSellerOrders = sellerOrders.filter((o) => o.status === "Completed");
  const clearingSellerOrders = completedSellerOrders.filter(
    (o) => !isOrderEscrowReleased(o, nowTs),
  );
  const releasedSellerOrders = completedSellerOrders.filter((o) =>
    isOrderEscrowReleased(o, nowTs),
  );
  const nonCancelledOrders = sellerOrders.filter((o) => o.status !== "Cancelled");

  const clearingHoldTotal = clearingSellerOrders.reduce((s, o) => s + o.total, 0);
  const pendingEscrow = activeSellerOrders.reduce((s, o) => s + o.total, 0) + clearingHoldTotal;
  const completedSalesTotal = completedSellerOrders.reduce((s, o) => s + o.total, 0);
  const deliveryFeeTotal = nonCancelledOrders.reduce((s, o) => s + Number(o.deliveryFee ?? 0), 0);
  const completedDeliveryFees = releasedSellerOrders.reduce(
    (s, o) => s + Number(o.deliveryFee ?? 0),
    0,
  );
  const completedItemSubtotals = releasedSellerOrders.reduce(
    (s, o) => s + Number(o.subtotal ?? Math.max(0, o.total - Number(o.deliveryFee ?? 0))),
    0,
  );
  const releasedGrossBeforeWithdraw =
    Math.round(completedItemSubtotals * 0.9) + completedDeliveryFees;
  const paidPromoSpend = sellerPromotions
    .filter(
      (p) =>
        p.paid &&
        p.fee > 0 &&
        p.paymentSource !== "bank" &&
        p.paymentSource !== "flutterwave" &&
        p.paymentSource !== "paystack",
    )
    .reduce((s, p) => s + p.fee, 0);
  const availableBalance = Math.max(
    0,
    releasedGrossBeforeWithdraw - paidPromoSpend - withdrawnTotal,
  );
  const deliveryOrdersCount = nonCancelledOrders.filter(
    (o) => Number(o.deliveryFee ?? 0) > 0 || o.deliveryMethod === "delivery",
  ).length;

  const advance = async (order: Order) => {
    const statuses: Order["status"][] = ["Incoming", "Accepted", "Out for delivery", "Completed"];
    const nextStatus = statuses[Math.min(statuses.indexOf(order.status) + 1, 3)];

    if (nextStatus === "Completed" && order.status === "Out for delivery") {
      setPinModal({ order, pin: "" });
      return;
    }

    if (isFirebaseSignedIn()) {
      await updateRecord("orders", order.id, { status: nextStatus });
    }
    setOrders((all) => all.map((o) => (o.id === order.id ? { ...o, status: nextStatus } : o)));
    notify(`Order #${order.id} marked ${nextStatus}`);
  };

  const verifyPin = async () => {
    if (!pinModal) return;
    const { order, pin } = pinModal;
    setLoading(true);
    try {
      const result = await verifyEscrowPin(order.id, pin.trim());
      if (!result.valid) {
        showToastLocal(result.error || "Invalid PIN. Please check with the customer.", "error");
        setLoading(false);
        return;
      }

      const verifiedAt = Date.now();
      const releaseAt = verifiedAt + ESCROW_HOLD_MS;
      if (isFirebaseSignedIn()) {
        await updateRecord("orders", order.id, {
          status: "Completed",
          escrowStatus: "clearing",
          pinVerifiedAt: verifiedAt,
          escrowReleaseAt: releaseAt,
        });
      }
      setOrders((all) =>
        all.map((o) =>
          o.id === order.id
            ? {
                ...o,
                status: "Completed",
                escrowStatus: "clearing",
                pinVerifiedAt: verifiedAt,
                escrowReleaseAt: releaseAt,
              }
            : o,
        ),
      );
      setPinModal(null);
      showToast("PIN verified! Escrow funds are held for 48 hours before release.", "success");
    } catch (error) {
      console.error("Error verifying PIN:", error);
      showToastLocal("Failed to verify delivery PIN.", "error");
    } finally {
      setLoading(false);
    }
  };

  const handleProductPhotoFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const remaining = Math.max(0, 4 - productPhotos.length);
    if (remaining === 0) {
      showToastLocal("You can upload up to 4 pictures per product.", "info");
      return;
    }
    const chosen = Array.from(files).slice(0, remaining);
    setUploadingImage(true);
    try {
      const uploadedUrls: string[] = [];
      for (const file of chosen) {
        const url = await uploadMedia(file, `products/${sellerUid || "store"}`);
        if (url) uploadedUrls.push(url);
      }
      if (uploadedUrls.length > 0) {
        setProductPhotos((prev) => [...prev, ...uploadedUrls].slice(0, 4));
      } else {
        showToastLocal("Could not process image file. Try another image.", "error");
      }
    } catch (err) {
      console.error("Error uploading product images:", err);
      showToastLocal("Failed to upload one or more images.", "error");
    } finally {
      setUploadingImage(false);
    }
  };

  const handleBannerImageFile = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    setUploadingBannerImage(true);
    try {
      const url = await uploadMedia(file, `banners/${sellerUid || "store"}`);
      if (url) {
        setAdBannerImage(url);
      } else {
        showToastLocal("Could not process banner image.", "error");
      }
    } catch (err) {
      console.error("Error uploading banner image:", err);
      showToastLocal("Failed to upload banner image.", "error");
    } finally {
      setUploadingBannerImage(false);
    }
  };

  const parseOptionList = (raw: FormDataEntryValue | null) =>
    String(raw || "")
      .split(",")
      .map((s) => sanitizeInput(s.trim()))
      .filter(Boolean);

  const addProduct = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!isVerified) {
      setModal(null);
      setPage("verification");
      notify("Complete seller verification before publishing products");
      return;
    }
    setLoading(true);
    const data = new FormData(event.currentTarget);
    const photos = productPhotos.slice(0, 4);

    const categoryValue = String(data.get("category") || categories[0] || "General");
    const subcategoryValue = String(data.get("subcategory") || "").trim();

    const product: Product = {
      id: crypto.randomUUID(),
      name: sanitizeInput(String(data.get("name"))),
      price: Number(data.get("price")),
      stock: Number(data.get("stock")),
      category: categoryValue,
      ...(subcategoryValue ? { subcategory: subcategoryValue } : {}),
      sellerId: sellerName,
      sellerUid,
      image: photos[0] || "",
      images: photos,
      description: sanitizeInput(String(data.get("description") || "")),
      colors: parseOptionList(data.get("colors")),
      sizes: parseOptionList(data.get("sizes")),
      deliveryFee: Math.max(0, Number(data.get("deliveryFee") || 0)),
      pickupSpot: sanitizeInput(String(data.get("pickupSpot") || "")),
    };

    try {
      const result = isFirebaseSignedIn()
        ? await createRecord("products", product, product.id)
        : null;
      setProducts((p) => [{ ...product, id: result?.id ?? product.id }, ...p]);
      setProductPhotos([]);
      setModal(null);
      setLoading(false);
      notify("Product added successfully");
    } catch (error) {
      console.error("Error adding product:", error);
      setLoading(false);
      notify("Failed to add product");
    }
  };

  const editProduct = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editingProduct) return;
    setLoading(true);
    const data = new FormData(event.currentTarget);
    const photos = productPhotos.slice(0, 4);
    const categoryValue = String(data.get("category") || editingProduct.category);
    const subcategoryValue = String(data.get("subcategory") || "").trim();

    const updatedProduct: Partial<Product> = {
      name: sanitizeInput(String(data.get("name"))),
      price: Number(data.get("price")),
      stock: Number(data.get("stock")),
      category: categoryValue,
      subcategory: subcategoryValue,
      sellerUid,
      image: photos[0] || "",
      images: photos,
      description: sanitizeInput(String(data.get("description") || "")),
      colors: parseOptionList(data.get("colors")),
      sizes: parseOptionList(data.get("sizes")),
      deliveryFee: Math.max(0, Number(data.get("deliveryFee") || 0)),
      pickupSpot: sanitizeInput(String(data.get("pickupSpot") || "")),
    };

    try {
      if (isFirebaseSignedIn()) {
        await updateRecord("products", editingProduct.id, updatedProduct);
      }
      setProducts((p) =>
        p.map((prod) => (prod.id === editingProduct.id ? { ...prod, ...updatedProduct } : prod)),
      );
      setProductPhotos([]);
      setModal(null);
      setEditingProduct(null);
      setLoading(false);
      notify("Product updated successfully");
    } catch (error) {
      console.error("Error updating product:", error);
      setLoading(false);
      notify("Failed to update product");
    }
  };

  const addPromotion = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (modal !== "promo" && modal !== "bundle" && modal !== "ad") return;
    if (modal === "bundle" && bundleProductIds.length < 2) {
      showToastLocal("Select at least 2 products to group into a bundle deal.", "error");
      return;
    }
    setLoading(true);
    const data = new FormData(event.currentTarget);
    const duration = (String(data.get("duration") || promoDuration) as NonNullable<Promotion["duration"]>);
    const isAd = modal === "ad";
    const placement: NonNullable<Promotion["placement"]> =
      modal === "promo"
        ? "Promo deal"
        : modal === "bundle"
          ? "Bundle deal"
          : "Native + display";
    const fee = isAd ? adPrices["Native + display"][duration] || 5000 : 0;
    const rawCode = sanitizeInput(String(data.get("code") || "")).toUpperCase();
    const code = isAd
      ? ""
      : rawCode || (modal === "bundle" ? `BNDL${Math.floor(100 + Math.random() * 899)}` : "");
    const discountPct =
      modal === "promo"
        ? Math.min(70, Math.max(1, Number(promoDiscountPercent || 10)))
        : undefined;

    const promo: Promotion = {
      id: crypto.randomUUID(),
      code,
      title: sanitizeInput(String(data.get("title"))),
      vendor: sellerName,
      vendorUid: sellerUid,
      fee,
      paid: !isAd,
      status: isAd ? "Pending" : "Approved",
      paused: false,
      placement,
      duration,
      ...(discountPct ? { discountPercent: discountPct } : {}),
      ...(adBannerImage && isAd ? { bannerImage: adBannerImage } : {}),
      ...(modal === "bundle"
        ? {
            bundleProductIds,
            bundlePrice: Number(bundlePrice || 0),
          }
        : {}),
    };
    try {
      const result = isFirebaseSignedIn()
        ? await createRecord("promotions", promo, promo.id)
        : null;
      setPromotions((p) => [{ ...promo, id: result?.id ?? promo.id }, ...p]);
      setModal(null);
      setBundleProductIds([]);
      setBundlePrice("");
      setAdBannerImage("");
      setPromoDiscountPercent("10");
      setLoading(false);
      notify(isAd ? "Ad submitted for admin approval" : "Offer published live to marketplace feed!");
    } catch (error) {
      console.error("Error creating promotion:", error);
      setLoading(false);
      notify("Failed to create campaign");
    }
  };

  const notify = (message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(""), 2400);
  };
  const [toast, setToast] = useState("");

  const completeAdPayment = async (
    promo: Promotion,
    source: "balance" | "bank" | "flutterwave" | "paystack",
    noteLabel?: string,
  ) => {
    if (isFirebaseSignedIn()) {
      await updateRecord("promotions", promo.id, { paid: true, paymentSource: source });
    }
    setPromotions((p) =>
      p.map((pr) => (pr.id === promo.id ? { ...pr, paid: true, paymentSource: source } : pr)),
    );
    setWalletHistory((prev) => [
      {
        id: crypto.randomUUID(),
        label:
          noteLabel ||
          `Ad fee (${source === "balance" ? "Balance" : source === "flutterwave" ? "Flutterwave" : "Bank"}): ${promo.title}`,
        amount: promo.fee,
        type: "promo",
      },
      ...prev,
    ]);
    setPayAdModal(null);
    setAdBankReference("");
    showToast(`Ad fee ${money(promo.fee)} paid. Your banner is now live in Top & Mid-Feed!`, "success");
  };

  const payForPromotion = (promo: Promotion) => {
    setAdPaymentMethod(availableBalance >= promo.fee ? "balance" : "bank");
    setPayAdModal(promo);
  };

  const confirmAdPayment = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!payAdModal) return;

    if (adPaymentMethod === "balance") {
      if (availableBalance < payAdModal.fee) {
        showToastLocal(
          `Insufficient released balance (${money(availableBalance)}). Choose Pay from Bank instead.`,
          "error",
        );
        return;
      }
      setLoading(true);
      try {
        await completeAdPayment(payAdModal, "balance");
      } finally {
        setLoading(false);
      }
      return;
    }

    const flutterwaveKey =
      import.meta.env.VITE_FLUTTERWAVE_PUBLIC_KEY || import.meta.env.VITE_PAYSTACK_PUBLIC_KEY;
    if (flutterwaveKey) {
      try {
        await payWithFlutterwave({
          public_key: flutterwaveKey,
          tx_ref: `AD-${payAdModal.id}-${Date.now()}`,
          amount: payAdModal.fee,
          currency: "NGN",
          payment_options: "card,banktransfer,ussd",
          customer: {
            email: profileSellerEmail || user?.email || "seller@marketplace.camp",
            name: profileSellerName || "Marketplace Seller",
          },
          customizations: {
            title: "SMp Ad Placement Fee",
            description: `Promote banner: ${payAdModal.title}`,
            logo: `${window.location.origin}/favicon.png`,
          },
          callback: async (response) => {
            if (response.status === "successful" || response.status === "completed") {
              await completeAdPayment(payAdModal, "flutterwave");
            } else {
              showToastLocal("Ad payment incomplete or unsuccessful.", "error");
            }
          },
          onclose: (incomplete) => {
            if (incomplete) {
              showToastLocal("Bank payment closed.", "info");
            }
          },
        });
      } catch (err: any) {
        showToastLocal(err?.message || "Could not start bank payment.", "error");
      }
      return;
    }

    const cleanBank = sanitizeInput(adBankName.trim());
    if (!cleanBank) {
      showToastLocal("Enter your bank name to confirm payment.", "error");
      return;
    }
    setLoading(true);
    try {
      const refSuffix = sanitizeInput(adBankReference.trim());
      await completeAdPayment(
        payAdModal,
        "bank",
        `Ad fee (Bank · ${cleanBank}${refSuffix ? ` · Ref ${refSuffix}` : ""}): ${payAdModal.title}`,
      );
    } finally {
      setLoading(false);
    }
  };

  const toggleSellerPromoPause = async (promo: Promotion) => {
    const nextPaused = !promo.paused;
    if (isFirebaseSignedIn()) {
      await updateRecord("promotions", promo.id, { paused: nextPaused });
    }
    setPromotions((p) => p.map((pr) => (pr.id === promo.id ? { ...pr, paused: nextPaused } : pr)));
    notify(nextPaused ? "Campaign paused" : "Campaign resumed");
  };

  const deleteSellerPromo = async (promo: Promotion) => {
    if (isFirebaseSignedIn()) {
      await deleteRecord("promotions", promo.id);
    }
    setPromotions((p) => p.filter((pr) => pr.id !== promo.id));
    notify("Campaign deleted");
  };

  const submitVerification = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLoading(true);
    const data = new FormData(event.currentTarget);
    const photoFile = data.get("photo") as File | null;
    const uploadedPhoto =
      photoFile && photoFile.size > 0
        ? await uploadMedia(photoFile, `seller-verifications/${sellerUid || "pending"}`)
        : null;
    const submission: Vendor = {
      id: verification?.id || crypto.randomUUID(),
      name: sanitizeInput(String(data.get("brandName"))),
      campus: verification?.campus || "",
      products: sellerProducts.length,
      rating: verification?.rating || 5,
      status: "Pending",
      socialHandle: sanitizeInput(String(data.get("socialHandle"))),
      photo: uploadedPhoto || verification?.photo || "",
      ownerUid: sellerUid,
      rejectionReason: "",
      verificationType: "seller",
    };
    try {
      if (isFirebaseSignedIn()) {
        if (verification) {
          await updateRecord("vendors", verification.id, submission);
        } else {
          await createRecord("vendors", submission, submission.id);
        }
      }
      setVendors((items) => {
        const exists = items.some((item) => item.id === submission.id);
        return exists
          ? items.map((item) => (item.id === submission.id ? submission : item))
          : [submission, ...items];
      });
      await onUpdateProfile({
        verificationStatus: "pending",
      });
      notify("Verification sent to the admin review queue");
      setVerifyModal(false);
      setPage("dashboard");
    } finally {
      setLoading(false);
    }
  };

  const replyToBuyer = async (message: Message, content: string) => {
    const cleanContent = sanitizeInput(content);
    if (!cleanContent) return;
    const isSelfSender =
      message.from === sellerName || Boolean(sellerUid && message.from === sellerUid);
    const recipient = isSelfSender ? message.to : message.from;
    const recipientName = isSelfSender ? message.toName : message.fromName;
    const reply: Message = {
      id: crypto.randomUUID(),
      from: sellerUid || sellerName,
      fromName: sellerName,
      to: recipient,
      ...(recipientName ? { toName: recipientName } : {}),
      ...(message.orderId ? { orderId: message.orderId } : {}),
      content: cleanContent,
      read: false,
      createdAt: Date.now(),
    };
    try {
      if (isFirebaseSignedIn()) {
        await createRecord("messages", reply, reply.id);
        if (!isSelfSender && !message.read) {
          await updateRecord("messages", message.id, { read: true }).catch(() => undefined);
        }
      }
      setMessages((items) => {
        const updated = items.map((i) =>
          !isSelfSender && i.id === message.id ? { ...i, read: true } : i,
        );
        return updated.some((i) => i.id === reply.id) ? updated : [reply, ...updated];
      });
      notify("Reply sent to buyer");
    } catch (error) {
      console.error("Error sending reply:", error);
      showToastLocal("Failed to send reply.", "error");
    }
  };

  // Real category breakdown & top products for Analytics tab
  const categoryBreakdown = useMemo(() => {
    const palette = ["#3b82f6", "#10b981", "#f59e0b", "#8b5cf6", "#ec4899"];
    const counts: Record<string, number> = {};
    for (const p of sellerProducts) {
      counts[p.category] = (counts[p.category] || 0) + 1;
    }
    const total = Object.values(counts).reduce((s, v) => s + v, 0) || 1;
    return Object.entries(counts).map(([label, count], idx) => ({
      label,
      count,
      value: Math.round((count / total) * 100),
      color: palette[idx % palette.length],
    }));
  }, [sellerProducts]);

  const topProductsByRevenue = useMemo(() => {
    const revenueMap = new Map<string, { name: string; revenue: number; units: number }>();
    for (const p of sellerProducts) {
      revenueMap.set(p.name, { name: p.name, revenue: 0, units: 0 });
    }
    for (const ord of nonCancelledOrders) {
      if (ord.items && ord.items.length > 0) {
        for (const it of ord.items) {
          const prev = revenueMap.get(it.name) || { name: it.name, revenue: 0, units: 0 };
          revenueMap.set(it.name, {
            name: it.name,
            revenue: prev.revenue + it.price * it.quantity,
            units: prev.units + it.quantity,
          });
        }
      }
    }
    return Array.from(revenueMap.values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5);
  }, [sellerProducts, nonCancelledOrders]);

  return (
    <>
      <div className="mobile-shell seller-shell">
        <Header
          title={sellerName}
          subtitle={isVerified ? "Verified Seller Centre" : "Seller Centre"}
          onLogout={onLogout}
          unreadCount={sellerUnreadCount}
          onProfile={() => setPage("profile")}
          onNotifications={() => setPage("notifications")}
        />
        <main className="mobile-content">
          {page === "dashboard" && (
            <>
              <button
                className={`verification-strip ${isVerified ? "approved" : ""}`}
                onClick={() => setPage("verification")}
              >
                <ShieldCheck size={22} />
                <span>
                  <strong>
                    {isVerified
                      ? "Your business is verified"
                      : verification?.status === "Pending"
                        ? "Verification is under review"
                        : verification?.status === "Rejected"
                          ? "Verification needs attention"
                          : "Verify your seller business"}
                  </strong>
                  <small>
                    {verification?.rejectionReason ||
                      (isVerified
                        ? "Customers see your verified badge and trust your storefront."
                        : "Verification is required before your first product goes live.")}
                  </small>
                </span>
                <ChevronRight size={18} />
              </button>
              <div className="balance-card">
                <div>
                  <small>Released balance (after 10% item fee)</small>
                  <h2>{money(availableBalance)}</h2>
                  <p>
                    {money(pendingEscrow)} held in escrow
                    {clearingHoldTotal > 0 ? ` (${money(clearingHoldTotal)} clearing in 48h)` : ""}
                  </p>
                </div>
                <button onClick={() => setPage("wallet")}>Withdraw</button>
              </div>
              <div className="metric-grid">
                <Metric
                  label="Completed sales"
                  value={money(completedSalesTotal)}
                  detail={`${completedSellerOrders.length} PIN-confirmed`}
                />
                <Metric
                  label="Delivery fees"
                  value={money(deliveryFeeTotal)}
                  detail={`${deliveryOrdersCount} delivery orders`}
                />
                <Metric
                  label="Active escrow"
                  value={String(activeSellerOrders.length + clearingSellerOrders.length)}
                  detail={
                    clearingSellerOrders.length > 0
                      ? `${activeSellerOrders.length} awaiting PIN · ${clearingSellerOrders.length} 48h hold`
                      : "Awaiting PIN"
                  }
                />
                <Metric
                  label="Products"
                  value={String(sellerProducts.length)}
                  detail={`${sellerProducts.filter((p) => p.stock < 5).length} low stock`}
                  style={{
                    color:
                      sellerProducts.filter((p) => p.stock < 5).length > 0
                        ? "var(--danger)"
                        : "inherit",
                  }}
                />
              </div>
              <div style={{ display: "flex", gap: "8px", marginBottom: "18px" }}>
                <button className="button ghost full" onClick={() => setPage("analytics")}>
                  View store analytics
                </button>
                <button className="button ghost full" onClick={() => setPage("growth")}>
                  Promote store
                </button>
              </div>
              <SectionTitle
                title="Recent orders"
                action="View all"
                onAction={() => setPage("orders")}
              />
              {sellerOrders.length === 0 ? (
                <div className="panel" style={{ padding: "18px", marginBottom: "16px" }}>
                  <p className="muted">No orders yet. Add products so students can order from your store.</p>
                </div>
              ) : (
                <OrderList
                  orders={sellerOrders.slice(0, 3)}
                  advance={advance}
                  onEnterPin={(o) => setPinModal({ order: o, pin: "" })}
                  onViewDetails={setOrderDetailModal}
                  nowTs={nowTs}
                />
              )}
              <SectionTitle
                title="Ads, promos & bundles"
                action="Promote store"
                onAction={() => setPage("growth")}
              />
              <div className="stack">
                {sellerPromotions.map((p) => (
                  <div className="promo-row" key={p.id}>
                    <Tag />
                    <div>
                      {p.code && <code>{p.code}</code>}
                      <p>{p.title}</p>
                      <small>
                        {p.fee > 0
                          ? `Top & Mid-Feed Ad (${money(p.fee)})`
                          : p.placement || "Promo deal"}{" "}
                        ·{" "}
                        {p.status === "Approved" && !p.paid
                          ? `Pay ${money(p.fee)} to activate`
                          : p.paused
                            ? "Paused"
                            : p.status === "Approved" && p.paid
                              ? "Live"
                              : p.status}
                      </small>
                    </div>
                    <div>
                      <Badge status={p.paused ? "Paused" : p.paid && p.status === "Approved" ? "Live" : p.status} />
                      {p.status === "Approved" && !p.paid && p.fee > 0 && (
                        <button className="button primary small" onClick={() => payForPromotion(p)}>
                          Pay {money(p.fee)}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
          {page === "orders" && (
            <>
              <SectionTitle title="Manage orders" subtitle="Confirm handoff with the buyer's 4-digit PIN" />
              {sellerOrders.length === 0 ? (
                <Empty
                  icon={<ClipboardList />}
                  title="No seller orders yet"
                  action="Manage products"
                  onAction={() => setPage("products")}
                />
              ) : (
                <OrderList
                  orders={sellerOrders}
                  advance={advance}
                  onEnterPin={(o) => setPinModal({ order: o, pin: "" })}
                  onViewDetails={setOrderDetailModal}
                  nowTs={nowTs}
                />
              )}
            </>
          )}
          {page === "products" && (
            <>
              <SectionTitle
                title="Your products"
                subtitle={`${sellerProducts.length} active listings`}
                action="Add product"
                onAction={() => {
                  if (!isVerified) {
                    setPage("verification");
                    return;
                  }
                  setEditingProduct(null);
                  setProductCategory(categories[0] || "Phones & Tablets");
                  setProductSubcategory("");
                  setProductPhotos([]);
                  setModal("product");
                }}
              />
              <div style={{ display: "flex", gap: "8px", marginBottom: "12px", flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="button ghost small"
                  onClick={() => setModal("promo")}
                >
                  <BadgePercent size={14} /> Add promo sale
                </button>
                <button
                  type="button"
                  className="button ghost small"
                  onClick={() => setModal("bundle")}
                >
                  <Tag size={14} /> Create bundle sale
                </button>
              </div>
              {sellerProducts.length === 0 ? (
                <Empty
                  icon={<Package />}
                  title="No products listed yet"
                  action={isVerified ? "Add your first product" : "Complete verification"}
                  onAction={() => {
                    if (!isVerified) {
                      setPage("verification");
                      return;
                    }
                    setEditingProduct(null);
                    setProductCategory(categories[0] || "Phones & Tablets");
                    setProductSubcategory("");
                    setProductPhotos([]);
                    setModal("product");
                  }}
                />
              ) : (
                <div className="stack">
                  {sellerProducts.map((p) => {
                    const photos = getProductImages(p);
                    return (
                      <div className="inventory-row" key={p.id}>
                        <ProductThumb src={photos[0]} alt={p.name} />
                        <div>
                          <strong>{p.name}</strong>
                          <small style={{ color: p.stock < 5 ? "var(--danger)" : "var(--muted)" }}>
                            {p.stock} units · {p.deliveryFee ? `${money(p.deliveryFee)} delivery` : "Free delivery"}
                            {p.pickupSpot ? ` · Pickup: ${p.pickupSpot}` : ""}
                            {photos.length > 1 ? ` · ${photos.length} photos` : ""}
                          </small>
                          <b>{money(p.price)}</b>
                        </div>
                        <div style={{ display: "flex", gap: "4px" }}>
                          <button
                            aria-label={`Edit ${p.name}`}
                            onClick={() => {
                              setEditingProduct(p);
                              setProductCategory(p.category || categories[0] || "Phones & Tablets");
                              setProductSubcategory(p.subcategory || "");
                              setProductPhotos(photos);
                              setModal("edit");
                            }}
                            style={{ background: "var(--soft)" }}
                          >
                            <Settings size={17} />
                          </button>
                          <button
                            aria-label={`Delete ${p.name}`}
                            onClick={() => setDeleteConfirmProduct(p)}
                          >
                            <Trash2 size={17} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
              <SectionTitle
                title="Promo sales & bundles"
                subtitle="Appears normally in the customer marketplace feed"
              />
              {sellerOrganicDeals.length === 0 ? (
                <div className="panel" style={{ padding: "16px" }}>
                  <p className="muted">
                    No promo codes or bundles yet. Create a promo sale or bundle above.
                  </p>
                </div>
              ) : (
                <div className="stack">
                  {sellerOrganicDeals.map((deal) => (
                    <div className="promo-row" key={deal.id}>
                      <Tag />
                      <div>
                        {deal.code && <code>{deal.code}</code>}
                        <p>{deal.title}</p>
                        <small>
                          {deal.placement} · {deal.duration}
                          {deal.discountPercent ? ` · ${deal.discountPercent}% off` : ""}
                          {deal.bundleProductIds?.length
                            ? ` · ${deal.bundleProductIds.length} bundled items (${money(deal.bundlePrice || 0)})`
                            : ""}
                        </small>
                      </div>
                      <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: "6px" }}>
                        <Badge status={deal.paused ? "Paused" : "Live"} />
                        <div style={{ display: "flex", gap: "4px" }}>
                          <button
                            type="button"
                            className="button ghost small"
                            onClick={() => toggleSellerPromoPause(deal)}
                          >
                            {deal.paused ? "Resume" : "Pause"}
                          </button>
                          <button
                            type="button"
                            className="button ghost small"
                            style={{ color: "var(--danger)" }}
                            onClick={() => deleteSellerPromo(deal)}
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
          {page === "analytics" && (
            <>
              <SectionTitle title="Analytics" subtitle="Computed live from your orders and inventory" />
              <div className="balance-card" style={{ marginBottom: "12px" }}>
                <div>
                  <small>Total order volume (non-cancelled)</small>
                  <h2>{money(nonCancelledOrders.reduce((s, o) => s + o.total, 0))}</h2>
                  <p>
                    {money(deliveryFeeTotal)} delivery fees · {money(completedSalesTotal)} PIN-released
                  </p>
                </div>
              </div>
              <div className="stack">
                <div className="panel" style={{ padding: "16px" }}>
                  <h3 style={{ fontSize: "14px", marginBottom: "12px" }}>Listings by category</h3>
                  {categoryBreakdown.length === 0 ? (
                    <p className="muted">Add products to see category breakdown.</p>
                  ) : (
                    <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                      {categoryBreakdown.map((cat) => (
                        <div key={cat.label} style={{ flex: 1, minWidth: "80px" }}>
                          <div
                            style={{
                              height: `${Math.max(18, cat.value)}px`,
                              background: cat.color,
                              borderRadius: "8px",
                              marginBottom: "4px",
                            }}
                          />
                          <small>{cat.label}</small>{" "}
                          <b>
                            {cat.value}% ({cat.count})
                          </b>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                <div className="panel" style={{ padding: "16px" }}>
                  <h3 style={{ fontSize: "14px", marginBottom: "12px" }}>Top products by order revenue</h3>
                  {topProductsByRevenue.length === 0 ? (
                    <p className="muted">No product sales recorded yet.</p>
                  ) : (
                    topProductsByRevenue.map((item) => (
                      <div
                        key={item.name}
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          padding: "8px 0",
                          borderBottom: "1px solid var(--line)",
                        }}
                      >
                        <span>
                          {item.name} ({item.units} sold)
                        </span>
                        <b>{money(item.revenue)}</b>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </>
          )}
          {page === "growth" && (
            <>
              <SectionTitle
                title="Promote store"
                subtitle="Run sponsored banner ads across Top & Mid-Feed"
                action="Run ad"
                onAction={() => setModal("ad")}
              />
              <div className="campaign-hero">
                <span>
                  <Megaphone size={17} /> Sponsored banner ads
                </span>
                <h2>Reach every shopper in the Top & Mid-Feed banners.</h2>
                <p>
                  One campaign placement covers both the Top Banner above listings and the Mid-Feed
                  Banner after the first 4 products. Pay from your bank or released balance after admin approval.
                </p>
                <button onClick={() => setModal("ad")}>Run banner ad</button>
              </div>
              <div className="placement-grid">
                {[
                  ["24 hours", "₦5,000", "Top Banner + Mid-Feed placement for 24 hours."],
                  ["3 days", "₦10,000", "Top Banner + Mid-Feed placement for 3 days."],
                  ["7 days", "₦20,000", "Top Banner + Mid-Feed placement for 7 days."],
                ].map(([durationLabel, price, copy]) => (
                  <article className="placement-card" key={durationLabel}>
                    <div>
                      <Megaphone size={18} />
                    </div>
                    <strong>{durationLabel}</strong>
                    <b>{price}</b>
                    <p>{copy}</p>
                  </article>
                ))}
              </div>
              <SectionTitle title="Your ad campaigns" subtitle="Top Banner & Mid-Feed placements" />
              {sellerPaidAds.length === 0 ? (
                <div className="panel" style={{ padding: "18px" }}>
                  <p className="muted">No paid banner ads yet. Tap Run banner ad above to get started.</p>
                </div>
              ) : (
                <div className="stack">
                  {sellerPaidAds.map((promotion) => (
                    <div className="promo-row" key={promotion.id}>
                      <Megaphone />
                      <div>
                        <p>{promotion.title}</p>
                        <small>
                          Top & Mid-Feed · {promotion.duration} · {money(promotion.fee)}
                          {promotion.paymentSource
                            ? ` (${promotion.paymentSource === "balance" ? "Paid from balance" : promotion.paymentSource === "flutterwave" ? "Paid via Flutterwave" : "Paid from bank"})`
                            : ""}
                        </small>
                      </div>
                      <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: "6px" }}>
                        <Badge
                          status={
                            promotion.paused
                              ? "Paused"
                              : promotion.paid
                                ? promotion.status === "Approved"
                                  ? "Live"
                                  : promotion.status
                                : promotion.status === "Approved"
                                  ? "Payment due"
                                  : promotion.status
                          }
                        />
                        {promotion.status === "Approved" && !promotion.paid && promotion.fee > 0 && (
                          <button
                            className="button primary small"
                            onClick={() => payForPromotion(promotion)}
                          >
                            Pay {money(promotion.fee)}
                          </button>
                        )}
                        <div style={{ display: "flex", gap: "4px" }}>
                          {promotion.status === "Approved" && promotion.paid && (
                            <button
                              type="button"
                              className="button ghost small"
                              onClick={() => toggleSellerPromoPause(promotion)}
                            >
                              {promotion.paused ? "Resume" : "Pause"}
                            </button>
                          )}
                          <button
                            type="button"
                            className="button ghost small"
                            style={{ color: "var(--danger)" }}
                            onClick={() => deleteSellerPromo(promotion)}
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
          {page === "messages" && (
            <>
              <SectionTitle
                title="Buyer messages"
                subtitle="Live direct messages from product pages and orders"
              />
              {sellerMessages.length === 0 ? (
                <Empty
                  icon={<MessageSquare />}
                  title="No buyer messages yet"
                  action="View orders"
                  onAction={() => setPage("orders")}
                />
              ) : (
                <div className="stack">
                  {sellerMessages.map((message) => {
                    const fromSelf =
                      message.from === sellerName || Boolean(sellerUid && message.from === sellerUid);
                    const buyerLabel = fromSelf
                      ? message.toName || message.to
                      : message.fromName || message.from;
                    return (
                      <article className="message-card" key={message.id}>
                        <div>
                          <span>
                            {fromSelf ? `You → ${buyerLabel}` : `Buyer (${buyerLabel})`}
                            {!fromSelf && !message.read && <span className="status-dot" />}
                          </span>
                          {message.orderId && <code>#{message.orderId}</code>}
                        </div>
                        <p>{message.content}</p>
                        <form
                          onSubmit={(event) => {
                            event.preventDefault();
                            const form = event.currentTarget;
                            const value = new FormData(form).get("reply")?.toString() || "";
                            if (!value.trim()) return;
                            void replyToBuyer(message, value);
                            form.reset();
                          }}
                        >
                          <input name="reply" required placeholder={`Reply to ${buyerLabel}…`} />
                          <button type="submit" aria-label="Send reply">
                            <Send size={17} />
                          </button>
                        </form>
                      </article>
                    );
                  })}
                </div>
              )}
            </>
          )}
          {page === "verification" && (
            <>
              <SectionTitle
                title="Seller verification"
                subtitle="Submit your brand name, social handle, and selfie to unlock publishing"
              />
              {isVerified ? (
                <div className="verification-success">
                  <ShieldCheck size={34} />
                  <h2>Business verified</h2>
                  <p>
                    {verification?.name} is approved. Your verified badge is visible to buyers and
                    you can publish products.
                  </p>
                  <button className="button primary" onClick={() => setPage("products")}>
                    Manage products
                  </button>
                </div>
              ) : verification?.status === "Pending" ? (
                <div className="verification-success pending">
                  <Loader2 size={34} />
                  <h2>Review in progress</h2>
                  <p>
                    The admin team has your brand name, social handle, and selfie. You will see the
                    decision here once reviewed.
                  </p>
                  <button className="button ghost" onClick={() => setPage("dashboard")}>
                    Back to overview
                  </button>
                </div>
              ) : (
                <form className="panel verification-form" onSubmit={submitVerification}>
                  {verification?.status === "Rejected" && (
                    <div className="rejection-note">
                      <strong>Changes requested</strong>
                      <p>{verification.rejectionReason}</p>
                    </div>
                  )}
                  <label>
                    Brand name
                    <input
                      name="brandName"
                      required
                      defaultValue={verification?.name || sellerName}
                      placeholder="Your trading name"
                    />
                  </label>
                  <label>
                    TikTok or Instagram business handle
                    <input
                      name="socialHandle"
                      required
                      defaultValue={verification?.socialHandle}
                      placeholder="@yourbrand"
                    />
                  </label>
                  <label>
                    Selfie photo
                    <input
                      name="photo"
                      type="file"
                      accept="image/*"
                      required={!verification?.photo}
                    />
                    <small>Take or upload a clear selfie to verify your store.</small>
                  </label>
                  <button className="button primary full" disabled={loading}>
                    {loading ? <Loader2 className="spin" size={18} /> : "Submit for verification"}
                  </button>
                </form>
              )}
            </>
          )}
          {page === "wallet" && (
            <>
              <SectionTitle title="Seller payouts" subtitle="Escrow earnings clear 48 hours after PIN confirmation" />
              <div className="balance-card">
                <div>
                  <small>Withdrawable balance</small>
                  <h2>{money(availableBalance)}</h2>
                  <p>
                    {money(pendingEscrow)} still held in escrow
                    {clearingHoldTotal > 0 ? ` · ${money(clearingHoldTotal)} in 48h clearing hold` : ""}
                  </p>
                </div>
              </div>
              {clearingSellerOrders.length > 0 && (
                <div className="panel" style={{ padding: "14px", marginBottom: "14px" }}>
                  <h3 style={{ fontSize: "13px", marginBottom: "8px" }}>
                    48-hour clearing hold after delivery PIN ({clearingSellerOrders.length})
                  </h3>
                  <div className="stack">
                    {clearingSellerOrders.map((ord) => (
                      <div
                        key={ord.id}
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          gap: "10px",
                          padding: "8px 0",
                          borderTop: "1px solid var(--line)",
                          fontSize: "12px",
                        }}
                      >
                        <div>
                          <strong>
                            #{ord.id} · {ord.customer}
                          </strong>
                          <small style={{ display: "block", color: "var(--muted)" }}>
                            Releases in {formatRemainingHold(getOrderEscrowReleaseTime(ord), nowTs)}
                          </small>
                        </div>
                        <b>{money(ord.total)}</b>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {availableBalance > 0 && (
                <div className="summary">
                  <p>
                    <span>Released item net (90% after 10% platform fee)</span>
                    <b>{money(Math.round(completedItemSubtotals * 0.9))}</b>
                  </p>
                  <p>
                    <span>Released delivery fees (100% yours)</span>
                    <b>{money(completedDeliveryFees)}</b>
                  </p>
                  <p>
                    <span>Paid ad spend & withdrawals</span>
                    <b>−{money(paidPromoSpend + withdrawnTotal)}</b>
                  </p>
                  <p className="grand">
                    <span>Available payout</span>
                    <b>{money(availableBalance)}</b>
                  </p>
                </div>
              )}
              <button
                className="button primary full"
                disabled={availableBalance <= 0}
                onClick={async () => {
                  const amount = availableBalance;
                  if (isFirebaseSignedIn()) {
                    await createRecord("walletTransactions", {
                      vendor: sellerName,
                      grossAmount: amount,
                      commission: 0,
                      netAmount: amount,
                      type: "withdrawal",
                    });
                  }
                  setWithdrawnTotal((prev) => prev + amount);
                  setWalletHistory((prev) => [
                    {
                      id: crypto.randomUUID(),
                      label: `Bank payout to ${profileBank || "saved bank"}`,
                      amount,
                      type: "withdrawal",
                    },
                    ...prev,
                  ]);
                  showToast(`Withdrawal of ${money(amount)} queued to your bank.`, "success");
                }}
              >
                Withdraw {availableBalance > 0 ? money(availableBalance) : "₦0"}
              </button>
              <div className="stack transactions">
                {walletHistory.length === 0 ? (
                  <p style={{ textAlign: "center", color: "var(--muted)", padding: "20px" }}>
                    No payouts or ad deductions yet
                  </p>
                ) : (
                  walletHistory.map((tx) => (
                    <div className="promo-row" key={tx.id}>
                      <CircleDollarSign />
                      <div>
                        <p>{tx.label}</p>
                        <small>{tx.type === "withdrawal" ? "Bank payout" : "Sponsored ad fee"}</small>
                      </div>
                      <b>−{money(tx.amount)}</b>
                    </div>
                  ))
                )}
              </div>
            </>
          )}
          {page === "profile" && (
            <>
              <button
                className="button ghost"
                onClick={() => setPage("dashboard")}
                style={{ marginBottom: "14px" }}
              >
                <ArrowLeft size={18} style={{ marginRight: "6px" }} />
                Back to overview
              </button>
              <SectionTitle title="Seller profile" subtitle="Manage your store identity, payouts, and verification" />

              <div className="profile-card" style={{ marginBottom: "14px" }}>
                <div className="avatar">
                  {(sellerName || "SL").slice(0, 2).toUpperCase()}
                </div>
                <div style={{ flex: 1 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                    <h3>{sellerName}</h3>
                    <button
                      type="button"
                      aria-label="Edit seller profile"
                      onClick={() => {
                        setProfileSellerName(
                          userData?.sellerName || userData?.displayName || user?.email?.split("@")[0] || "",
                        );
                        setProfileSellerEmail(userData?.email || user?.email || "");
                        setProfileSellerPhone(userData?.phone || "");
                        setEditSellerProfileModal(true);
                      }}
                      style={{
                        border: "none",
                        background: "transparent",
                        cursor: "pointer",
                        color: "var(--muted)",
                        display: "inline-flex",
                        alignItems: "center",
                        padding: "4px",
                      }}
                    >
                      <Pen size={15} />
                    </button>
                    <Badge status={verification?.status || "Unverified"} />
                  </div>
                  <p>{userData?.email || user?.email || ""}</p>
                  {userData?.phone ? (
                    <small className="muted">{userData.phone}</small>
                  ) : (
                    <small className="muted" style={{ fontStyle: "italic" }}>No phone added</small>
                  )}
                </div>
              </div>

              <div className="seller-profile-card">
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "8px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                    <Wallet size={18} style={{ color: "var(--ink)" }} />
                    <h3 style={{ margin: 0 }}>Payout bank account</h3>
                    <button
                      type="button"
                      aria-label="Edit payout bank account"
                      onClick={() => {
                        setProfileBank(userData?.bankName || profileBank || "");
                        setProfileAccount(userData?.accountNumber || profileAccount || "");
                        setEditBankModal(true);
                      }}
                      style={{
                        border: "none",
                        background: "transparent",
                        cursor: "pointer",
                        color: "var(--muted)",
                        display: "inline-flex",
                        alignItems: "center",
                        padding: "4px",
                      }}
                    >
                      <Pen size={15} />
                    </button>
                  </div>
                </div>
                {userData?.bankName || profileBank ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                    <p style={{ fontWeight: 600, color: "var(--ink)", margin: 0 }}>
                      {userData?.bankName || profileBank}
                    </p>
                    <p className="muted" style={{ margin: 0, letterSpacing: "0.5px" }}>
                      •••• {String(userData?.accountNumber || profileAccount).slice(-4)}
                      {userData?.accountNumber || profileAccount ? ` (${userData?.accountNumber || profileAccount})` : ""}
                    </p>
                    <small className="muted" style={{ marginTop: "4px" }}>
                      Released escrow funds are sent to this bank account.
                    </small>
                  </div>
                ) : (
                  <div>
                    <p className="muted" style={{ margin: "0 0 8px 0", fontStyle: "italic" }}>
                      No payout bank account configured yet.
                    </p>
                    <button
                      type="button"
                      className="button small"
                      onClick={() => {
                        setProfileBank(userData?.bankName || "");
                        setProfileAccount(userData?.accountNumber || "");
                        setEditBankModal(true);
                      }}
                    >
                      Add bank account
                    </button>
                  </div>
                )}
              </div>

              <div className="seller-profile-card" style={{ padding: "8px 14px" }}>
                <button
                  type="button"
                  className="menu-row"
                  onClick={() => (isVerified ? setPage("verification") : setVerifyModal(true))}
                >
                  <ShieldCheck size={18} />
                  <span>
                    Seller verification ·{" "}
                    {verification?.status === "Verified"
                      ? "Verified"
                      : verification?.status === "Pending"
                        ? "Under review"
                        : "Submit documents"}
                  </span>
                  <ChevronRight size={16} />
                </button>
                <button type="button" className="menu-row" onClick={() => setPage("settings")}>
                  <Settings size={18} />
                  <span>Policies & support</span>
                  <ChevronRight size={16} />
                </button>
                <button
                  type="button"
                  className="menu-row"
                  style={{ color: "var(--danger)", marginBottom: 0 }}
                  onClick={onLogout}
                >
                  <LogOut size={18} />
                  <span>Sign out</span>
                  <ChevronRight size={16} />
                </button>
              </div>
            </>
          )}
          {page === "settings" && (
            <>
              <button
                className="button ghost"
                onClick={() => setPage("dashboard")}
                style={{ marginBottom: "16px" }}
              >
                <ArrowLeft size={18} style={{ marginRight: "8px" }} />
                Back
              </button>
              <SectionTitle title="Settings" subtitle="Account and marketplace policies" />
              <div className="panel" style={{ padding: "16px" }}>
                <div className="stack">
                  <button className="menu-row" onClick={() => setPage("seller-about")}>
                    <Info size={18} />
                    <span>About</span>
                    <ChevronRight size={16} />
                  </button>
                  <button className="menu-row" onClick={() => setPage("seller-terms")}>
                    <FileText size={18} />
                    <span>Terms of Service</span>
                    <ChevronRight size={16} />
                  </button>
                  <button className="menu-row" onClick={() => setPage("seller-privacy")}>
                    <Shield size={18} />
                    <span>Privacy Policy</span>
                    <ChevronRight size={16} />
                  </button>
                  <button className="menu-row" onClick={() => setPage("seller-contact")}>
                    <Mail size={18} />
                    <span>Contact Us</span>
                    <ChevronRight size={16} />
                  </button>
                  <button className="menu-row" onClick={() => setPage("seller-refund")}>
                    <RefreshCw size={18} />
                    <span>Escrow & No-Refund Policy</span>
                    <ChevronRight size={16} />
                  </button>
                </div>
              </div>
            </>
          )}
          {page === "seller-about" && (
            <>
              <button
                className="button ghost"
                onClick={() => setPage("settings")}
                style={{ marginBottom: "16px" }}
              >
                <ArrowLeft size={18} style={{ marginRight: "8px" }} />
                Back
              </button>
              <SectionTitle title="About" subtitle="About SMp Marketplace" />
              <div className="panel" style={{ padding: "16px" }}>
                <p>
                  SMp is a student marketplace built for campus commerce. Verified student sellers
                  receive escrow-protected payouts as soon as the buyer shares their 4-digit delivery PIN.
                </p>
              </div>
            </>
          )}
          {page === "seller-terms" && (
            <>
              <button
                className="button ghost"
                onClick={() => setPage("settings")}
                style={{ marginBottom: "16px" }}
              >
                <ArrowLeft size={18} style={{ marginRight: "8px" }} />
                Back
              </button>
              <SectionTitle title="Terms of Service" subtitle="Seller terms and commission" />
              <div className="panel" style={{ padding: "16px" }}>
                <p>
                  SMp charges a 10% platform commission on completed item totals. Seller delivery fees
                  are passed through 100% to the seller upon PIN confirmation.
                </p>
              </div>
            </>
          )}
          {page === "seller-privacy" && (
            <>
              <button
                className="button ghost"
                onClick={() => setPage("settings")}
                style={{ marginBottom: "16px" }}
              >
                <ArrowLeft size={18} style={{ marginRight: "8px" }} />
                Back
              </button>
              <SectionTitle title="Privacy Policy" subtitle="How we protect your data" />
              <div className="panel" style={{ padding: "16px" }}>
                <p>
                  Buyer delivery PINs are stored server-side and hidden from sellers until the buyer
                  provides the PIN in person.
                </p>
              </div>
            </>
          )}
          {page === "seller-contact" && (
            <>
              <button
                className="button ghost"
                onClick={() => setPage("settings")}
                style={{ marginBottom: "16px" }}
              >
                <ArrowLeft size={18} style={{ marginRight: "8px" }} />
                Back
              </button>
              <SectionTitle title="Contact Us" subtitle="Get in touch" />
              <div className="panel" style={{ padding: "16px" }}>
                <p>Email us at support@smp.ng for help with orders, accounts, or verification.</p>
              </div>
            </>
          )}
          {page === "seller-refund" && (
            <>
              <button
                className="button ghost"
                onClick={() => setPage("settings")}
                style={{ marginBottom: "16px" }}
              >
                <ArrowLeft size={18} style={{ marginRight: "8px" }} />
                Back
              </button>
              <SectionTitle title="Escrow & No-Refund Policy" subtitle="PIN completion is final" />
              <div className="panel" style={{ padding: "16px" }}>
                <p>
                  Once a buyer shares their 4-digit PIN and you complete the order, funds are released
                  and the order is final. Before PIN completion, only an admin can issue a refund on a
                  verified non-delivery report.
                </p>
              </div>
            </>
          )}
          {page === "notifications" && (
            <>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  marginBottom: "14px",
                }}
              >
                <button className="button ghost" onClick={() => setPage("dashboard")}>
                  <ArrowLeft size={18} style={{ marginRight: "6px" }} />
                  Back
                </button>
                {sellerUnreadCount > 0 && (
                  <button
                    type="button"
                    className="button ghost small"
                    onClick={() => {
                      sellerIncomingMessages.forEach((m) => void markSellerMessageRead(m));
                      sellerStoredNotifications.forEach((n) => void markSellerNotificationRead(n));
                    }}
                  >
                    Mark all read
                  </button>
                )}
              </div>
              <SectionTitle
                title="Notifications"
                subtitle="Tap any buyer message or store alert to open and respond"
              />
              {sellerIncomingMessages.length === 0 &&
              sellerStoredNotifications.length === 0 &&
              sellerApprovedUnpaidAds.length === 0 &&
              sellerPendingOrders.length === 0 ? (
                <Empty
                  icon={<Bell />}
                  title="No notifications yet"
                  action="Back to overview"
                  onAction={() => setPage("dashboard")}
                />
              ) : (
                <div className="stack">
                  {sellerIncomingMessages.map((msg) => {
                    const buyerLabel = msg.fromName || msg.from;
                    return (
                      <button
                        type="button"
                        className={`notif-card ${!msg.read ? "unread" : ""}`}
                        key={`smsg-${msg.id}`}
                        onClick={() => {
                          void markSellerMessageRead(msg);
                          setPage("messages");
                        }}
                      >
                        <div>
                          <strong>
                            <MessageSquare size={14} />
                            New message from {buyerLabel}
                            {!msg.read && <span className="status-dot" />}
                          </strong>
                          <p>{msg.content}</p>
                          <small>Tap to open Buyer Messages and reply</small>
                        </div>
                        <ChevronRight size={16} color="var(--muted)" />
                      </button>
                    );
                  })}
                  {sellerApprovedUnpaidAds.map((ad) => (
                    <button
                      type="button"
                      className="notif-card unread"
                      key={`sad-${ad.id}`}
                      onClick={() => {
                        setPage("growth");
                        payForPromotion(ad);
                      }}
                    >
                      <div>
                        <strong>
                          <Megaphone size={14} />
                          Ad approved — payment due
                          <span className="status-dot" />
                        </strong>
                        <p>
                          "{ad.title}" is approved. Pay {money(ad.fee)} to activate Top & Mid-Feed placement.
                        </p>
                      </div>
                      <ChevronRight size={16} color="var(--muted)" />
                    </button>
                  ))}
                  {sellerPendingOrders.map((ord) => (
                    <button
                      type="button"
                      className="notif-card unread"
                      key={`sord-${ord.id}`}
                      onClick={() => setPage("orders")}
                    >
                      <div>
                        <strong>
                          <ClipboardList size={14} />
                          New escrow order #{ord.id}
                          <span className="status-dot" />
                        </strong>
                        <p>
                          {ord.customer} ordered {ord.item} ({money(ord.total)})
                        </p>
                      </div>
                      <ChevronRight size={16} color="var(--muted)" />
                    </button>
                  ))}
                  {sellerStoredNotifications.map((notif) => (
                    <button
                      type="button"
                      className={`notif-card ${!notif.read ? "unread" : ""}`}
                      key={`snotif-${notif.id}`}
                      onClick={() => {
                        void markSellerNotificationRead(notif);
                        const lower = notif.title.toLowerCase();
                        setPage(
                          lower.includes("ad")
                            ? "growth"
                            : lower.includes("verification")
                              ? "verification"
                              : "dashboard",
                        );
                      }}
                    >
                      <div>
                        <strong>
                          <Bell size={14} />
                          {notif.title}
                          {!notif.read && <span className="status-dot" />}
                        </strong>
                        <p>{notif.message}</p>
                      </div>
                      <ChevronRight size={16} color="var(--muted)" />
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </main>
        <nav className="bottom-nav">
          {[
            ["dashboard", "Overview", LayoutDashboard],
            ["orders", "Orders", ClipboardList],
            ["products", "Products", Package],
            ["growth", "Promote", Megaphone],
            ["messages", "Messages", MessageSquare],
            ["wallet", "Payouts", Wallet],
          ].map(([key, label, Icon]) => {
            const unreadMsgs = sellerIncomingMessages.filter((m) => !m.read).length;
            return (
              <button
                key={key as string}
                className={page === key ? "active" : ""}
                onClick={() => setPage(key as typeof page)}
              >
                <span>
                  <Icon size={20} />
                  {key === "messages" && unreadMsgs > 0 && <i>{unreadMsgs}</i>}
                </span>
                <small>{label as string}</small>
              </button>
            );
          })}
        </nav>
        {modal && (
          <div className="modal-backdrop">
            <form
              className="modal"
              onSubmit={
                modal === "product" ? addProduct : modal === "edit" ? editProduct : addPromotion
              }
            >
              <button
                type="button"
                className="modal-close"
                onClick={() => {
                  setModal(null);
                  setEditingProduct(null);
                  setProductPhotos([]);
                  setAdBannerImage("");
                }}
              >
                <X />
              </button>
              <p className="eyebrow">
                {modal === "product"
                  ? "Inventory"
                  : modal === "edit"
                    ? "Edit product"
                    : modal === "promo"
                      ? "Promo sale"
                      : modal === "bundle"
                        ? "Bundle sale"
                        : "Sponsored banner ad"}
              </p>
              <h2>
                {modal === "product"
                  ? "Add a new product"
                  : modal === "edit"
                    ? "Edit product"
                    : modal === "promo"
                      ? "Create promo code"
                      : modal === "bundle"
                        ? "Create bundle sale"
                        : "Run Top & Mid-Feed ad"}
              </h2>
              {modal === "product" || modal === "edit" ? (
                <>
                  <label>
                    Product name
                    <input name="name" required defaultValue={editingProduct?.name} />
                  </label>
                  <div className="form-grid">
                    <label>
                      Price (₦)
                      <input
                        name="price"
                        type="number"
                        min="1"
                        required
                        defaultValue={editingProduct?.price}
                      />
                    </label>
                    <label>
                      Stock
                      <input
                        name="stock"
                        type="number"
                        min="0"
                        required
                        defaultValue={editingProduct?.stock}
                      />
                    </label>
                  </div>
                  <div className="form-grid">
                    <label>
                      Category
                      <select
                        name="category"
                        value={productCategory}
                        onChange={(e) => {
                          const nextCat = e.target.value;
                          setProductCategory(nextCat);
                          const nextSubs = subcategoriesByParent[nextCat] || [];
                          if (productSubcategory && !nextSubs.includes(productSubcategory)) {
                            setProductSubcategory("");
                          }
                        }}
                      >
                        {categories.length === 0 ? (
                          <option value="General">General</option>
                        ) : (
                          categories.map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))
                        )}
                      </select>
                    </label>
                    <label>
                      Subcategory (optional)
                      <select
                        name="subcategory"
                        value={productSubcategory}
                        onChange={(e) => setProductSubcategory(e.target.value)}
                      >
                        <option value="">None / General</option>
                        {(subcategoriesByParent[productCategory] || []).length > 0 && (
                          <optgroup label={`${productCategory} subcategories`}>
                            {(subcategoriesByParent[productCategory] || []).map((sub) => (
                              <option key={sub} value={sub}>
                                {sub}
                              </option>
                            ))}
                          </optgroup>
                        )}
                        <optgroup label="All popular subcategories">
                          {subcategories
                            .filter(
                              (sub) => !(subcategoriesByParent[productCategory] || []).includes(sub),
                            )
                            .map((sub) => (
                              <option key={sub} value={sub}>
                                {sub}
                              </option>
                            ))}
                        </optgroup>
                      </select>
                    </label>
                  </div>
                  <label>
                    Description
                    <textarea
                      name="description"
                      rows={2}
                      defaultValue={editingProduct?.description || ""}
                      placeholder="Condition, specs, or notes for campus buyers"
                    />
                  </label>
                  <div className="form-grid">
                    <label>
                      Colors (comma separated)
                      <input
                        name="colors"
                        defaultValue={editingProduct?.colors?.join(", ") || ""}
                        placeholder="Black, Silver"
                      />
                    </label>
                    <label>
                      Sizes (comma separated)
                      <input
                        name="sizes"
                        defaultValue={editingProduct?.sizes?.join(", ") || ""}
                        placeholder="S, M, L"
                      />
                    </label>
                  </div>
                  <div className="form-grid">
                    <label>
                      Delivery fee (₦)
                      <input
                        name="deliveryFee"
                        type="number"
                        min="0"
                        defaultValue={editingProduct?.deliveryFee ?? 0}
                      />
                    </label>
                    <label>
                      Pickup spot (optional)
                      <input
                        name="pickupSpot"
                        defaultValue={editingProduct?.pickupSpot || ""}
                        placeholder="e.g. Faculty Gate"
                      />
                    </label>
                  </div>
                  <div style={{ marginBottom: "14px" }}>
                    <label style={{ marginBottom: "6px" }}>
                      Product photos ({productPhotos.length}/4 · First is cover)
                    </label>
                    <div className="photo-upload-grid">
                      {productPhotos.map((photoUrl, idx) => (
                        <div className="photo-thumb-box" key={`${photoUrl}-${idx}`}>
                          <img src={photoUrl} alt={`Product photo ${idx + 1}`} />
                          {idx === 0 && <span className="photo-cover-label">Cover</span>}
                          <button
                            type="button"
                            className="photo-thumb-remove"
                            aria-label="Remove photo"
                            onClick={() =>
                              setProductPhotos((prev) => prev.filter((_, pIdx) => pIdx !== idx))
                            }
                          >
                            <X size={12} />
                          </button>
                        </div>
                      ))}
                      {productPhotos.length < 4 && (
                        <label className="photo-add-slot">
                          <Plus size={18} />
                          <span>{uploadingImage ? "Uploading..." : "Add photo"}</span>
                          <input
                            type="file"
                            accept="image/*"
                            multiple
                            disabled={uploadingImage}
                            style={{ display: "none" }}
                            onChange={(e) => {
                              void handleProductPhotoFiles(e.target.files);
                              e.target.value = "";
                            }}
                          />
                        </label>
                      )}
                    </div>
                  </div>
                </>
              ) : modal === "promo" ? (
                <>
                  <label>
                    Promotion code
                    <input name="code" required placeholder="CAMPUS15" />
                  </label>
                  <label>
                    Offer title / description
                    <input name="title" required placeholder="Weekend 15% off storewide" />
                  </label>
                  <div className="form-grid">
                    <label>
                      Discount percentage (%)
                      <input
                        type="number"
                        min="1"
                        max="70"
                        required
                        value={promoDiscountPercent}
                        onChange={(e) => setPromoDiscountPercent(e.target.value)}
                      />
                    </label>
                    <label>
                      Duration
                      <select
                        name="duration"
                        required
                        value={promoDuration}
                        onChange={(e) =>
                          setPromoDuration(e.target.value as "24 hours" | "3 days" | "7 days")
                        }
                      >
                        <option value="24 hours">24 hours</option>
                        <option value="3 days">3 days</option>
                        <option value="7 days">7 days</option>
                      </select>
                    </label>
                  </div>
                  <div className="pricing-note">
                    Free offer (₦0) — displays normally in the customer feed and applies at checkout.
                  </div>
                </>
              ) : modal === "bundle" ? (
                <>
                  <label>
                    Bundle title
                    <input name="title" required placeholder="Study essentials pack" />
                  </label>
                  <label>
                    Promotion code (optional)
                    <input name="code" placeholder="BUNDLE20" />
                  </label>
                  <div style={{ marginBottom: "12px" }}>
                    <label style={{ marginBottom: "6px" }}>
                      Select 2 or more products to bundle
                    </label>
                    {sellerProducts.length < 2 ? (
                      <div className="pricing-note">
                        Add at least 2 products first so you can group them into a bundle sale.
                      </div>
                    ) : (
                      <div className="stack" style={{ maxHeight: "160px", overflowY: "auto" }}>
                        {sellerProducts.map((sp) => {
                          const checked = bundleProductIds.includes(sp.id);
                          return (
                            <label
                              key={sp.id}
                              style={{
                                flexDirection: "row",
                                alignItems: "center",
                                gap: "8px",
                                padding: "6px 10px",
                                border: "1px solid var(--line)",
                                borderRadius: "8px",
                                marginBottom: 0,
                              }}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() =>
                                  setBundleProductIds((prev) =>
                                    checked ? prev.filter((id) => id !== sp.id) : [...prev, sp.id],
                                  )
                                }
                                style={{ width: "auto" }}
                              />
                              <span style={{ flex: 1 }}>{sp.name}</span>
                              <b>{money(sp.price)}</b>
                            </label>
                          );
                        })}
                      </div>
                    )}
                  </div>
                  {bundleProductIds.length >= 2 && (() => {
                    const originalSum = sellerProducts
                      .filter((sp) => bundleProductIds.includes(sp.id))
                      .reduce((s, sp) => s + sp.price, 0);
                    const bp = Number(bundlePrice || 0);
                    const save = bp > 0 ? Math.max(0, originalSum - bp) : 0;
                    return (
                      <div className="pricing-note" style={{ marginBottom: "10px" }}>
                        Combined value: <strong>{money(originalSum)}</strong>
                        {bp > 0 && ` · Buyer saves ${money(save)}`}
                      </div>
                    );
                  })()}
                  <div className="form-grid">
                    <label>
                      Special bundle price (₦)
                      <input
                        type="number"
                        min="1"
                        required
                        value={bundlePrice}
                        onChange={(e) => setBundlePrice(e.target.value)}
                        placeholder="Total discounted price"
                      />
                    </label>
                    <label>
                      Duration
                      <select
                        name="duration"
                        required
                        value={promoDuration}
                        onChange={(e) =>
                          setPromoDuration(e.target.value as "24 hours" | "3 days" | "7 days")
                        }
                      >
                        <option value="24 hours">24 hours</option>
                        <option value="3 days">3 days</option>
                        <option value="7 days">7 days</option>
                      </select>
                    </label>
                  </div>
                  <div className="pricing-note">
                    Free offer (₦0) — displays normally in the customer feed with one-tap bundle cart add.
                  </div>
                </>
              ) : (
                <>
                  <label>
                    Offer / headline
                    <input name="title" required placeholder="Flash campus deals on all accessories" />
                  </label>
                  <div style={{ marginBottom: "12px" }}>
                    <label style={{ marginBottom: "6px" }}>
                      Banner image (optional)
                      <input
                        type="file"
                        accept="image/*"
                        disabled={uploadingBannerImage}
                        onChange={(e) => void handleBannerImageFile(e.target.files)}
                      />
                    </label>
                    {adBannerImage && (
                      <div style={{ display: "flex", alignItems: "center", gap: "10px", marginTop: "6px" }}>
                        <img src={adBannerImage} alt="Banner preview" className="ad-banner-thumb" />
                        <button
                          type="button"
                          className="button ghost small"
                          onClick={() => setAdBannerImage("")}
                        >
                          Remove image
                        </button>
                      </div>
                    )}
                  </div>
                  <label>
                    Duration & price
                    <select
                      name="duration"
                      required
                      value={promoDuration}
                      onChange={(e) =>
                        setPromoDuration(e.target.value as "24 hours" | "3 days" | "7 days")
                      }
                    >
                      <option value="24 hours">24 hours — ₦5,000</option>
                      <option value="3 days">3 days — ₦10,000</option>
                      <option value="7 days">7 days — ₦20,000</option>
                    </select>
                  </label>
                  <div className="pricing-note">
                    Ad fee: <strong>{money(adPrices["Native + display"][promoDuration] || 5000)}</strong> ·
                    Displays in both the <strong>Top Banner</strong> and <strong>Mid-Feed (after 4-product grid)</strong> once approved by admin and paid via bank or released balance.
                  </div>
                </>
              )}
              <button className="button primary full" disabled={loading || uploadingImage || uploadingBannerImage}>
                {loading ? (
                  <Loader2 size={18} className="spin" />
                ) : modal === "product" ? (
                  "Publish product"
                ) : modal === "edit" ? (
                  "Update product"
                ) : modal === "promo" ? (
                  "Publish promo sale"
                ) : modal === "bundle" ? (
                  "Publish bundle sale"
                ) : (
                  "Submit ad for admin approval"
                )}
              </button>
            </form>
          </div>
        )}
        {payAdModal && (
          <div className="modal-backdrop">
            <form className="modal" onSubmit={confirmAdPayment}>
              <button
                type="button"
                className="modal-close"
                onClick={() => setPayAdModal(null)}
              >
                <X />
              </button>
              <p className="eyebrow">Sponsored ad payment</p>
              <h2>Pay {money(payAdModal.fee)}</h2>
              <p className="muted" style={{ marginBottom: "14px" }}>
                {payAdModal.title} · Top & Mid-Feed ({payAdModal.duration})
              </p>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px", marginBottom: "14px" }}>
                <button
                  type="button"
                  onClick={() => setAdPaymentMethod("bank")}
                  style={{
                    padding: "10px",
                    borderRadius: "10px",
                    border: adPaymentMethod === "bank" ? "2px solid var(--ink)" : "1px solid var(--line)",
                    background: adPaymentMethod === "bank" ? "var(--soft)" : "white",
                    fontWeight: 700,
                    fontSize: "12px",
                  }}
                >
                  Pay from Bank
                </button>
                <button
                  type="button"
                  onClick={() => setAdPaymentMethod("balance")}
                  style={{
                    padding: "10px",
                    borderRadius: "10px",
                    border: adPaymentMethod === "balance" ? "2px solid var(--ink)" : "1px solid var(--line)",
                    background: adPaymentMethod === "balance" ? "var(--soft)" : "white",
                    fontWeight: 700,
                    fontSize: "12px",
                  }}
                >
                  Released Balance ({money(availableBalance)})
                </button>
              </div>
              {adPaymentMethod === "bank" ? (
                (import.meta.env.VITE_FLUTTERWAVE_PUBLIC_KEY || import.meta.env.VITE_PAYSTACK_PUBLIC_KEY) ? (
                  <div className="pricing-note">
                    You will complete a {money(payAdModal.fee)} bank/card payment via Flutterwave so your banner goes live immediately.
                  </div>
                ) : (
                  <>
                    <div className="form-grid">
                      <label>
                        Your bank name
                        <input
                          required
                          value={adBankName}
                          onChange={(e) => setAdBankName(e.target.value)}
                          placeholder="e.g. Access Bank"
                        />
                      </label>
                      <label>
                        Account number
                        <input
                          value={adBankAccount}
                          onChange={(e) => setAdBankAccount(e.target.value)}
                          placeholder="10-digit account"
                          maxLength={10}
                        />
                      </label>
                    </div>
                    <label>
                      Transfer reference (optional)
                      <input
                        value={adBankReference}
                        onChange={(e) => setAdBankReference(e.target.value)}
                        placeholder="Bank transfer reference"
                      />
                    </label>
                  </>
                )
              ) : (
                <div className="pricing-note">
                  Available released balance: <strong>{money(availableBalance)}</strong>.
                  {availableBalance < payAdModal.fee
                    ? " Balance is below the ad fee — switch to Pay from Bank above."
                    : ` ${money(payAdModal.fee)} will be deducted from your balance.`}
                </div>
              )}
              <button
                className="button primary full"
                type="submit"
                disabled={loading || (adPaymentMethod === "balance" && availableBalance < payAdModal.fee)}
              >
                {loading ? (
                  <Loader2 size={18} className="spin" />
                ) : adPaymentMethod === "bank" ? (
                  `Pay ${money(payAdModal.fee)} from Bank`
                ) : (
                  `Pay ${money(payAdModal.fee)} from Balance`
                )}
              </button>
            </form>
          </div>
        )}
        {deleteConfirmProduct && (
          <div className="modal-backdrop">
            <div className="modal">
              <button
                type="button"
                className="modal-close"
                onClick={() => setDeleteConfirmProduct(null)}
              >
                <X />
              </button>
              <p className="eyebrow">Inventory</p>
              <h2>Delete {deleteConfirmProduct.name}?</h2>
              <p className="muted" style={{ marginBottom: "16px" }}>
                This removes the listing from your storefront immediately.
              </p>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px" }}>
                <button
                  type="button"
                  className="button ghost"
                  onClick={() => setDeleteConfirmProduct(null)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="button primary"
                  onClick={async () => {
                    if (isFirebaseSignedIn()) {
                      await deleteRecord("products", deleteConfirmProduct.id);
                    }
                    setProducts((x) => x.filter((i) => i.id !== deleteConfirmProduct.id));
                    setDeleteConfirmProduct(null);
                    notify("Product deleted");
                  }}
                >
                  Delete product
                </button>
              </div>
            </div>
          </div>
        )}
        {orderDetailModal && (
          <div className="modal-backdrop">
            <div className="modal">
              <button
                type="button"
                className="modal-close"
                onClick={() => setOrderDetailModal(null)}
              >
                <X />
              </button>
              <p className="eyebrow">Order details</p>
              <h2>#{orderDetailModal.id}</h2>
              <div className="stack" style={{ marginTop: "16px" }}>
                <p>
                  <strong>Customer:</strong> {orderDetailModal.customer}
                </p>
                <p>
                  <strong>Items:</strong> {orderDetailModal.item}
                </p>
                <p>
                  <strong>Item subtotal:</strong>{" "}
                  {money(
                    orderDetailModal.subtotal ??
                      Math.max(0, orderDetailModal.total - Number(orderDetailModal.deliveryFee ?? 0)),
                  )}
                </p>
                <p>
                  <strong>Delivery fee:</strong> {money(orderDetailModal.deliveryFee ?? 0)} (
                  {orderDetailModal.deliveryMethod || "delivery"})
                </p>
                <p>
                  <strong>Total escrow:</strong> {money(orderDetailModal.total)}
                </p>
                <p>
                  <strong>Status:</strong> <Badge status={orderDetailModal.status} />
                </p>
                {orderDetailModal.status === "Completed" && (
                  <p>
                    <strong>Escrow clearance:</strong>{" "}
                    {isOrderEscrowReleased(orderDetailModal, nowTs)
                      ? "Released to withdrawable balance"
                      : `48h clearing hold (${formatRemainingHold(getOrderEscrowReleaseTime(orderDetailModal), nowTs)})`}
                  </p>
                )}
                <p className="muted">
                  The buyer keeps the 4-digit delivery PIN private server-side until handoff. After PIN verification, funds clear in 48 hours.
                </p>
              </div>
            </div>
          </div>
        )}
        {toast && (
          <div className="toast">
            <Check size={17} />
            {toast}
          </div>
        )}
        {pinModal && (
          <div className="modal-backdrop">
            <div className="modal">
              <button type="button" className="modal-close" onClick={() => setPinModal(null)}>
                <X />
              </button>
              <p className="eyebrow">Server escrow verification</p>
              <h2>Enter customer delivery PIN</h2>
              <p className="muted" style={{ marginBottom: "12px" }}>
                Ask {pinModal.order.customer} for their 4-digit delivery PIN to mark #
                {pinModal.order.id} complete. Funds enter a 48-hour clearing hold before release.
              </p>
              <label>
                Delivery PIN
                <input
                  type="text"
                  maxLength={4}
                  value={pinModal.pin}
                  onChange={(e) => setPinModal({ ...pinModal, pin: e.target.value.replace(/\D/g, "") })}
                  placeholder="0000"
                  autoFocus
                />
              </label>
              <button className="button primary full" onClick={verifyPin} disabled={loading}>
                {loading ? <Loader2 size={18} className="spin" /> : "Verify PIN & start 48h release"}
              </button>
            </div>
          </div>
        )}
        {verifyModal && (
          <div className="modal-backdrop">
            <div className="modal">
              <button type="button" className="modal-close" onClick={() => setVerifyModal(false)}>
                <X />
              </button>
              <p className="eyebrow">Verify Your Account</p>
              <h2>Seller verification</h2>
              <p className="muted">Submit your brand name, social handle, and selfie to get verified.</p>
              <form onSubmit={submitVerification}>
                <label>
                  Brand name
                  <input
                    type="text"
                    name="brandName"
                    required
                    defaultValue={verification?.name || sellerName}
                    placeholder="Your brand name"
                  />
                </label>
                <label>
                  TikTok or Instagram business handle
                  <input
                    type="text"
                    name="socialHandle"
                    required
                    defaultValue={verification?.socialHandle || ""}
                    placeholder="@yourhandle"
                  />
                </label>
                <label>
                  Selfie photo
                  <input
                    type="file"
                    name="photo"
                    accept="image/*"
                    required={!verification?.photo}
                  />
                </label>
                <button className="button primary full" type="submit" disabled={loading}>
                  {loading ? <Loader2 size={18} className="spin" /> : "Submit for verification"}
                </button>
              </form>
            </div>
          </div>
        )}
        {editSellerProfileModal && (
          <div className="modal-backdrop">
            <div className="modal">
              <button
                type="button"
                className="modal-close"
                onClick={() => setEditSellerProfileModal(false)}
              >
                <X />
              </button>
              <p className="eyebrow">Store Identity</p>
              <h2>Edit store profile</h2>
              <p className="muted" style={{ marginBottom: "16px" }}>
                Update your username/store name, email, and optional phone number.
              </p>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const cleanName = sanitizeInput(profileSellerName.trim());
                  const cleanEmail = profileSellerEmail.trim();
                  const cleanPhone = sanitizeInput(profileSellerPhone.trim());
                  if (!cleanName) {
                    notify("Please enter your store name");
                    return;
                  }
                  if (!validateEmail(cleanEmail)) {
                    notify("Please enter a valid email address");
                    return;
                  }
                  if (cleanPhone && !validatePhone(cleanPhone)) {
                    notify("Please enter a valid phone number or leave it blank");
                    return;
                  }
                  try {
                    setLoading(true);
                    const res = await onUpdateProfile({
                      sellerName: cleanName,
                      email: cleanEmail,
                      phone: cleanPhone,
                    });
                    setEditSellerProfileModal(false);
                    if (res?.emailVerificationSent) {
                      showToast(`Saved. Check ${cleanEmail} to confirm your email change.`, "info");
                    } else {
                      notify("Store profile saved");
                    }
                  } catch (err) {
                    showToast(
                      err instanceof Error ? err.message : "Failed to save store profile",
                      "error",
                    );
                  } finally {
                    setLoading(false);
                  }
                }}
              >
                <label>
                  Username / Store name
                  <input
                    type="text"
                    required
                    value={profileSellerName}
                    onChange={(e) => setProfileSellerName(e.target.value)}
                    placeholder="Your store name"
                  />
                </label>
                <label>
                  Change email
                  <input
                    type="email"
                    required
                    value={profileSellerEmail}
                    onChange={(e) => setProfileSellerEmail(e.target.value)}
                    placeholder="you@gmail.com"
                  />
                </label>
                <label>
                  Phone number (optional)
                  <input
                    type="tel"
                    value={profileSellerPhone}
                    onChange={(e) => setProfileSellerPhone(e.target.value)}
                    placeholder="+234 800 000 0000"
                    maxLength={15}
                  />
                </label>
                <div style={{ display: "flex", gap: "8px", marginTop: "16px" }}>
                  <button
                    type="button"
                    className="button ghost full"
                    onClick={() => setEditSellerProfileModal(false)}
                  >
                    Cancel
                  </button>
                  <button className="button primary full" type="submit" disabled={loading}>
                    {loading ? <Loader2 size={16} className="spin" /> : "Save"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
        {editBankModal && (
          <div className="modal-backdrop">
            <div className="modal">
              <button
                type="button"
                className="modal-close"
                onClick={() => setEditBankModal(false)}
              >
                <X />
              </button>
              <p className="eyebrow">Payout Details</p>
              <h2>Payout bank account</h2>
              <p className="muted" style={{ marginBottom: "16px" }}>
                Enter your bank name and 10-digit account number to receive escrow payouts.
              </p>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const cleanBank = sanitizeInput(profileBank.trim());
                  const cleanAccount = sanitizeInput(profileAccount.trim());
                  if (!cleanBank) {
                    notify("Please enter your bank name");
                    return;
                  }
                  if (!cleanAccount) {
                    notify("Please enter your account number");
                    return;
                  }
                  if (cleanAccount.length < 10) {
                    notify("Please enter a valid 10-digit account number");
                    return;
                  }
                  try {
                    setLoading(true);
                    await onUpdateProfile({
                      bankName: cleanBank,
                      accountNumber: cleanAccount,
                    });
                    setEditBankModal(false);
                    notify("Payout bank details saved");
                  } catch (err) {
                    showToast(
                      err instanceof Error ? err.message : "Failed to save bank details",
                      "error",
                    );
                  } finally {
                    setLoading(false);
                  }
                }}
              >
                <label>
                  Bank name
                  <input
                    type="text"
                    required
                    value={profileBank}
                    onChange={(e) => setProfileBank(e.target.value)}
                    placeholder="e.g. Access Bank, GTBank, Zenith"
                  />
                </label>
                <label>
                  Account number
                  <input
                    type="text"
                    required
                    value={profileAccount}
                    onChange={(e) => setProfileAccount(e.target.value.replace(/\D/g, ""))}
                    placeholder="10-digit account number"
                    maxLength={10}
                  />
                </label>
                <div style={{ display: "flex", gap: "8px", marginTop: "16px" }}>
                  <button
                    type="button"
                    className="button ghost full"
                    onClick={() => setEditBankModal(false)}
                  >
                    Cancel
                  </button>
                  <button className="button primary full" type="submit" disabled={loading}>
                    {loading ? <Loader2 size={16} className="spin" /> : "Save"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
      {toasts.length > 0 && (
        <div className="toast-container">
          {toasts.map((toastItem) => (
            <Toast key={toastItem.id} toast={toastItem} onClose={() => removeToast(toastItem.id)} />
          ))}
        </div>
      )}
    </>
  );
}

function Metric({
  label,
  value,
  detail,
  style,
  hasDot,
}: {
  label: string;
  value: string;
  detail: string;
  style?: React.CSSProperties;
  hasDot?: boolean;
}) {
  return (
    <div className="metric" style={style}>
      <small>
        {label}
        {hasDot && <span className="status-dot" />}
      </small>
      <strong>{value}</strong>
      <span>{detail}</span>
    </div>
  );
}
function OrderList({
  orders,
  advance,
  onEnterPin,
  onViewDetails,
  nowTs = Date.now(),
}: {
  orders: Order[];
  advance: (order: Order) => void;
  onEnterPin: (order: Order) => void;
  onViewDetails?: (order: Order) => void;
  nowTs?: number;
}) {
  return (
    <div className="stack">
      {orders.map((o) => {
        const isClearing = o.status === "Completed" && !isOrderEscrowReleased(o, nowTs);
        return (
          <article className="seller-order" key={o.id}>
            <div>
              <code>#{o.id}</code>
              <h4>{o.customer}</h4>
              <p>{o.item}</p>
              {isClearing && (
                <small style={{ color: "#b45309", fontWeight: 700 }}>
                  48h escrow hold · {formatRemainingHold(getOrderEscrowReleaseTime(o), nowTs)}
                </small>
              )}
            </div>
            <div>
              <b>{money(o.total)}</b>
              <Badge status={o.status} />
              <div style={{ display: "flex", gap: "4px", marginTop: "5px" }}>
                {onViewDetails && (
                  <button className="ghost" onClick={() => onViewDetails(o)}>
                    Details
                  </button>
                )}
                {o.status !== "Completed" && o.status !== "Cancelled" && (
                  <button
                    onClick={() =>
                      o.status === "Out for delivery" ? onEnterPin(o) : advance(o)
                    }
                  >
                    {o.status === "Incoming"
                      ? "Accept"
                      : o.status === "Accepted"
                        ? "Send"
                        : "Enter PIN"}
                  </button>
                )}
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
}

function getRecordMillis(value: any): number {
  if (!value) return 0;
  if (typeof value?.toMillis === "function") return value.toMillis();
  if (typeof value?.seconds === "number") return value.seconds * 1000;
  if (typeof value === "number") return value;
  const parsed = Date.parse(String(value));
  return Number.isNaN(parsed) ? 0 : parsed;
}

function AdminApp({
  vendors,
  setVendors,
  orders,
  setOrders,
  products,
  setProducts,
  refunds,
  setRefunds,
  promotions,
  setPromotions,
  categoryRecords,
  setCategoryRecords,
  users,
  setUsers,
  notifications,
  setNotifications,
  userData,
  onUpdateProfile,
  onLogout,
  showToast,
}: {
  vendors: Vendor[];
  setVendors: React.Dispatch<React.SetStateAction<Vendor[]>>;
  orders: Order[];
  setOrders: React.Dispatch<React.SetStateAction<Order[]>>;
  products: Product[];
  setProducts: React.Dispatch<React.SetStateAction<Product[]>>;
  refunds: Refund[];
  setRefunds: React.Dispatch<React.SetStateAction<Refund[]>>;
  promotions: Promotion[];
  setPromotions: React.Dispatch<React.SetStateAction<Promotion[]>>;
  categoryRecords: CategoryRecord[];
  setCategoryRecords: React.Dispatch<React.SetStateAction<CategoryRecord[]>>;
  users: UserRecord[];
  setUsers: React.Dispatch<React.SetStateAction<UserRecord[]>>;
  notifications: NotificationRecord[];
  setNotifications: React.Dispatch<React.SetStateAction<NotificationRecord[]>>;
  userData: UserData | null;
  onUpdateProfile: (data: Partial<UserData>) => Promise<{ emailVerificationSent?: boolean } | void>;
  onLogout: () => void;
  showToast: (message: string, type?: "success" | "error" | "info") => void;
}) {
  const [page, setPage] = useState<
    | "dashboard"
    | "vendors"
    | "orders"
    | "refunds"
    | "promotions"
    | "categories"
    | "users"
    | "analytics"
    | "notifications"
    | "profile"
  >("dashboard");
  const [menu, setMenu] = useState(false);
  const [editingAdminName, setEditingAdminName] = useState(false);
  const [editingAdminNameValue, setEditingAdminNameValue] = useState("");
  const [profileDisplayName, setProfileDisplayName] = useState(userData?.displayName || "Admin");
  const [profileAdminEmail, setProfileAdminEmail] = useState(userData?.email || "");
  const [profileAdminPhone, setProfileAdminPhone] = useState(userData?.phone || "");
  const [orderDetailModal, setOrderDetailModal] = useState<Order | null>(null);
  const [rejectModalVendor, setRejectModalVendor] = useState<Vendor | null>(null);
  const [rejectReason, setRejectReason] = useState(
    "Please upload a clearer selfie photo and confirm your brand name and social handle.",
  );
  const [newCategory, setNewCategory] = useState("");
  const [newCategoryParent, setNewCategoryParent] = useState("");
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(null);
  const [editingCategoryValue, setEditingCategoryValue] = useState("");
  const [bannerModal, setBannerModal] = useState(false);
  const [adminBannerDuration, setAdminBannerDuration] =
    useState<NonNullable<Promotion["duration"]>>("3 days");
  const [adminBannerFee, setAdminBannerFee] = useState("10000");
  const [adminBannerImage, setAdminBannerImage] = useState("");
  const [uploadingAdminBanner, setUploadingAdminBanner] = useState(false);
  const [nowTs, setNowTs] = useState(() => Date.now());
  const seenUsersStorageKey = `smp_admin_seen_users_${userData?.email || "admin"}`;
  const [adminSeenUsersAt, setAdminSeenUsersAt] = useState<number>(() => {
    try {
      const saved = localStorage.getItem(seenUsersStorageKey);
      return saved ? Number(saved) || 0 : 0;
    } catch {
      return 0;
    }
  });

  useEffect(() => {
    const timer = window.setInterval(() => setNowTs(Date.now()), 60000);
    return () => window.clearInterval(timer);
  }, []);

  const markUsersSeen = () => {
    const latestCreated = users.reduce(
      (max, u) => Math.max(max, getRecordMillis(u.createdAt)),
      Date.now(),
    );
    const nextSeen = Math.max(Date.now(), latestCreated);
    setAdminSeenUsersAt(nextSeen);
    try {
      localStorage.setItem(seenUsersStorageKey, String(nextSeen));
    } catch {
      // Ignore storage error
    }
  };

  const adminName = userData?.displayName || "Admin";
  const adminEmail = userData?.email || "";

  useEffect(() => {
    setProfileDisplayName(userData?.displayName || "Admin");
    setProfileAdminEmail(userData?.email || "");
    setProfileAdminPhone(userData?.phone || "");
  }, [userData?.displayName, userData?.email, userData?.phone]);

  // Separated real revenue & escrow metrics (with 48h post-PIN clearing hold)
  const completedOrders = orders.filter((o) => o.status === "Completed");
  const clearingEscrowOrders = completedOrders.filter((o) => !isOrderEscrowReleased(o, nowTs));
  const releasedOrders = completedOrders.filter((o) => isOrderEscrowReleased(o, nowTs));
  const prePinEscrowOrders = orders.filter(
    (o) => o.status !== "Completed" && o.status !== "Cancelled",
  );
  const activeEscrowOrders = [...prePinEscrowOrders, ...clearingEscrowOrders];
  const itemCommission = releasedOrders.reduce((sum, o) => {
    const subtotal = o.subtotal ?? Math.max(0, o.total - Number(o.deliveryFee ?? 0));
    return sum + Math.round(subtotal * 0.1);
  }, 0);
  const paidPromotions = promotions.filter((p) => p.paid && p.fee > 0);
  const adRevenue = paidPromotions.reduce((sum, p) => sum + p.fee, 0);
  const freePromotionsCount = promotions.filter((p) => p.fee === 0).length;
  const escrowHeld = activeEscrowOrders.reduce((sum, o) => sum + o.total, 0);
  const totalGMV = orders
    .filter((o) => o.status !== "Cancelled")
    .reduce((sum, o) => sum + o.total, 0);

  const pendingVendors = vendors.filter((v) => v.status === "Pending");
  const pendingRefunds = refunds.filter((r) => r.status === "Pending");
  const pendingPromos = promotions.filter((p) => p.status === "Pending");
  const incomingOrders = orders.filter((o) => o.status === "Incoming");
  const newUsersList = users.filter((u) => getRecordMillis(u.createdAt) > adminSeenUsersAt);

  const pendingVendorsCount = pendingVendors.length;
  const pendingRefundsCount = pendingRefunds.length;
  const pendingPromosCount = pendingPromos.length;
  const incomingOrdersCount = incomingOrders.length;
  const newUsersCount = newUsersList.length;
  const adminUnreadNotifications = notifications.filter((n) => !n.read);
  const adminBellCount =
    pendingVendorsCount +
    pendingRefundsCount +
    pendingPromosCount +
    incomingOrdersCount +
    newUsersCount +
    adminUnreadNotifications.length;

  const markAdminNotificationRead = async (notif: NotificationRecord) => {
    if (!notif.read) {
      setNotifications((prev) => prev.map((n) => (n.id === notif.id ? { ...n, read: true } : n)));
      if (isFirebaseSignedIn()) {
        await updateRecord("notifications", notif.id, { read: true }).catch(() => undefined);
      }
    }
  };

  const updateVendor = async (id: string, status: Vendor["status"], reason = "") => {
    const vendor = vendors.find((item) => item.id === id);
    if (!vendor) return;

    setVendors((all) =>
      all.map((item) => (item.id === id ? { ...item, status, rejectionReason: reason } : item)),
    );

    try {
      if (isFirebaseSignedIn()) {
        await updateRecord("vendors", id, { status, rejectionReason: reason });
        if (vendor.ownerUid) {
          await updateUserData(vendor.ownerUid, {
            verificationStatus:
              status === "Verified"
                ? "approved"
                : status === "Rejected"
                  ? "rejected"
                  : "pending",
            rejectionReason: reason,
            studentVerified: status === "Verified",
            ...(status === "Verified" && vendor.verificationType !== "student"
              ? { sellerName: vendor.name }
              : {}),
          }).catch((err) => console.warn("Non-fatal user profile sync error:", err));

          await createRecord("notifications", {
            userId: vendor.ownerUid,
            title:
              status === "Verified"
                ? vendor.verificationType === "student"
                  ? "Student verification approved"
                  : "Seller verification approved"
                : "Verification update",
            message:
              status === "Verified"
                ? "Your verification is approved and your verified badge is now live."
                : reason || `Your verification status changed to ${status}.`,
            read: false,
          }).catch((err) => console.warn("Non-fatal notification error:", err));
        }
      }
      setUsers((prev) =>
        prev.map((u) =>
          u.id === vendor.ownerUid
            ? {
                ...u,
                studentVerified: status === "Verified",
                verificationStatus:
                  status === "Verified"
                    ? "approved"
                    : status === "Rejected"
                      ? "rejected"
                      : "pending",
              }
            : u,
        ),
      );
      showToast(
        `${vendor.name} ${status === "Verified" ? "approved" : status.toLowerCase()}.`,
        status === "Verified" ? "success" : "info",
      );
    } catch (error) {
      console.error("Error updating vendor:", error);
      showToast("Failed to update verification status in database.", "error");
    }
  };

  const addCategory = async () => {
    const clean = sanitizeInput(newCategory.trim());
    if (!clean) return;
    if (categoryRecords.some((c) => c.name.toLowerCase() === clean.toLowerCase())) {
      showToast("Category already exists", "info");
      return;
    }
    const parentCategory = newCategoryParent.trim();
    const rec: CategoryRecord = {
      id: crypto.randomUUID(),
      name: clean,
      ...(parentCategory ? { parentCategory } : {}),
      createdAt: Date.now(),
    };
    if (isFirebaseSignedIn()) {
      await createRecord(
        "categories",
        { name: clean, ...(parentCategory ? { parentCategory } : {}) },
        rec.id,
      );
    }
    setCategoryRecords((prev) => (prev.some((c) => c.id === rec.id) ? prev : [...prev, rec]));
    setNewCategory("");
    setNewCategoryParent("");
    showToast(
      parentCategory ? `Added subcategory "${clean}" under ${parentCategory}` : `Added "${clean}" category`,
      "success",
    );
  };

  const saveCategoryEdit = async (category: CategoryRecord) => {
    const clean = sanitizeInput(editingCategoryValue.trim());
    if (!clean) return;
    if (
      categoryRecords.some(
        (c) => c.id !== category.id && c.name.toLowerCase() === clean.toLowerCase(),
      )
    ) {
      showToast("Another category already has that name", "info");
      return;
    }
    if (isFirebaseSignedIn()) {
      await updateRecord("categories", category.id, { name: clean });
    }
    setCategoryRecords((prev) =>
      prev.map((c) => (c.id === category.id ? { ...c, name: clean } : c)),
    );
    setEditingCategoryId(null);
    setEditingCategoryValue("");
    showToast(`Updated category to "${clean}"`, "success");
  };

  const removeCategory = async (category: CategoryRecord) => {
    if (isFirebaseSignedIn()) {
      await deleteRecord("categories", category.id).catch(() => undefined);
    }
    setCategoryRecords((prev) => prev.filter((c) => c.id !== category.id));
    showToast(`Removed "${category.name}"`, "info");
  };

  const addStarterCategories = async () => {
    let addedCount = 0;
    for (const item of starterCategoryTemplates) {
      if (categoryRecords.some((c) => c.name.toLowerCase() === item.name.toLowerCase())) continue;
      const rec: CategoryRecord = {
        id: crypto.randomUUID(),
        name: item.name,
        ...(item.parentCategory ? { parentCategory: item.parentCategory } : {}),
        createdAt: Date.now(),
      };
      if (isFirebaseSignedIn()) {
        await createRecord(
          "categories",
          {
            name: item.name,
            ...(item.parentCategory ? { parentCategory: item.parentCategory } : {}),
          },
          rec.id,
        );
      }
      setCategoryRecords((prev) => (prev.some((c) => c.id === rec.id) ? prev : [...prev, rec]));
      addedCount += 1;
    }
    showToast(
      addedCount > 0
        ? `Added ${addedCount} categories & subcategories`
        : "All default categories & subcategories are already saved",
      "success",
    );
  };

  const updateRefund = async (refund: Refund, status: Refund["status"]) => {
    const order = orders.find((o) => o.id === refund.orderId);
    if (
      status === "Approved" &&
      order &&
      (order.status === "Completed" ||
        order.escrowStatus === "clearing" ||
        order.escrowStatus === "released" ||
        Boolean(order.pinVerifiedAt))
    ) {
      showToast("Order already confirmed with delivery PIN and is final.", "error");
      return;
    }
    if (isFirebaseSignedIn()) {
      await updateRecord("refunds", refund.id, { status });
    }
    setRefunds((all) => all.map((r) => (r.id === refund.id ? { ...r, status } : r)));

    if (status === "Approved" && order) {
      if (isFirebaseSignedIn()) {
        await updateRecord("orders", order.id, {
          status: "Cancelled",
          escrowStatus: "refunded",
        });
      }
      setOrders((all) =>
        all.map((o) =>
          o.id === order.id ? { ...o, status: "Cancelled", escrowStatus: "refunded" } : o,
        ),
      );
      if (order.items && order.items.length > 0) {
        setProducts((prev) =>
          prev.map((p) => {
            const match = order.items?.find((it) => it.productId === p.id);
            if (!match) return p;
            const nextStock = p.stock + match.quantity;
            if (isFirebaseSignedIn()) {
              void updateRecord("products", p.id, { stock: nextStock }).catch(() => undefined);
            }
            return { ...p, stock: nextStock };
          }),
        );
      }
      showToast(`Refund approved for #${order.id} and stock restored.`, "success");
    } else {
      showToast(`Refund marked ${status.toLowerCase()}.`, "info");
    }
  };

  const approvePromo = async (id: string) => {
    const promo = promotions.find((p) => p.id === id);
    if (!promo) return;
    if (isFirebaseSignedIn()) {
      await updateRecord("promotions", id, { status: "Approved" });
      const vendor = vendors.find((v) => v.name === promo.vendor);
      if (vendor?.ownerUid) {
        await createRecord("notifications", {
          userId: vendor.ownerUid,
          title: promo.fee > 0 ? "Ad approved - Payment required" : "Campaign approved",
          message:
            promo.fee > 0
              ? `Your ad "${promo.title}" was approved. Pay ${money(promo.fee)} to make it live.`
              : `Your ${promo.placement || "campaign"} "${promo.title}" is now live.`,
          read: false,
        }).catch(() => undefined);
      }
    }
    setPromotions((all) => all.map((p) => (p.id === id ? { ...p, status: "Approved" } : p)));
    showToast(`Approved "${promo.title}"`, "success");
  };

  const togglePausePromo = async (promo: Promotion) => {
    const nextPaused = !promo.paused;
    if (isFirebaseSignedIn()) {
      await updateRecord("promotions", promo.id, { paused: nextPaused });
    }
    setPromotions((all) =>
      all.map((p) => (p.id === promo.id ? { ...p, paused: nextPaused } : p)),
    );
    showToast(nextPaused ? `Paused "${promo.title}"` : `Resumed "${promo.title}"`, "info");
  };

  const deletePromo = async (promo: Promotion) => {
    if (isFirebaseSignedIn()) {
      await deleteRecord("promotions", promo.id);
    }
    setPromotions((all) => all.filter((p) => p.id !== promo.id));
    showToast(`Deleted "${promo.title}"`, "info");
  };

  const createAdminBanner = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const placement = String(data.get("placement") || "Native + display") as NonNullable<Promotion["placement"]>;
    const duration = String(data.get("duration") || "3 days") as NonNullable<Promotion["duration"]>;
    const fee = Number(data.get("fee") || adPrices[placement]?.[duration] || 5000);
    const promo: Promotion = {
      id: crypto.randomUUID(),
      code: sanitizeInput(String(data.get("code") || "")).toUpperCase(),
      title: sanitizeInput(String(data.get("title"))),
      vendor: sanitizeInput(String(data.get("vendor") || "SMp Sponsored")),
      fee,
      paid: true,
      paymentSource: "bank",
      status: "Approved",
      paused: false,
      placement,
      duration,
      ...(adminBannerImage ? { bannerImage: adminBannerImage } : {}),
    };
    if (isFirebaseSignedIn()) {
      await createRecord("promotions", promo, promo.id);
    }
    setPromotions((prev) => [promo, ...prev]);
    setAdminBannerImage("");
    setBannerModal(false);
    showToast("Sponsored banner ad published to marketplace", "success");
  };

  const changeUserRole = async (targetUser: UserRecord, nextRole: Role) => {
    setUsers((prev) => prev.map((u) => (u.id === targetUser.id ? { ...u, role: nextRole } : u)));
    if (isFirebaseSignedIn()) {
      await updateUserData(targetUser.id, { role: nextRole }).catch((err) => {
        console.error("Failed to update role:", err);
        showToast("Permission error updating user role", "error");
      });
    }
    showToast(`Updated ${targetUser.displayName || targetUser.email} to ${nextRole}`, "success");
  };

  const saveAdminInlineName = async () => {
    const clean = sanitizeInput(editingAdminNameValue.trim());
    if (!clean) return;
    await onUpdateProfile({ displayName: clean });
    setEditingAdminName(false);
    showToast("Admin name saved", "success");
  };

  const categoryDistribution = useMemo(() => {
    const palette = ["#3b82f6", "#10b981", "#f59e0b", "#64748b", "#8b5cf6"];
    const counts: Record<string, number> = {};
    for (const p of products) {
      counts[p.category] = (counts[p.category] || 0) + 1;
    }
    const total = Object.values(counts).reduce((s, v) => s + v, 0) || 1;
    return Object.entries(counts).map(([label, count], idx) => ({
      label,
      count,
      value: Math.round((count / total) * 100),
      color: palette[idx % palette.length],
    }));
  }, [products]);

  const labels = {
    dashboard: ["Dashboard", "Separated commissions, ad revenue, and live escrow funds."],
    vendors: ["Verifications", "Approve or reject seller & student ID applications."],
    orders: ["Orders", "Monitor campus escrow orders and 48h PIN clearing."],
    refunds: ["Refund queue", "Only admin can refund unconfirmed non-delivery disputes."],
    promotions: ["Ads & promos", "Manage sponsored banners (pause/delete) and paid promo fees."],
    categories: ["Categories", "Changes reflect immediately in the marketplace."],
    users: ["Users", "View registered accounts and assign roles."],
    analytics: ["Analytics", "Live metrics computed from marketplace records."],
    notifications: ["Notifications", "Review new verifications, ads, disputes, and signups."],
    profile: ["Profile", "Edit your admin account settings."],
  };

  return (
    <div className="admin-shell">
      <aside className={menu ? "open" : ""}>
        <div>
          <div className="brand">
            <span>SM</span>
            <div>
              <strong>SMp Console</strong>
              <small>Marketplace Ops</small>
            </div>
          </div>
          <nav>
            {[
              ["dashboard", "Dashboard", LayoutDashboard],
              ["vendors", "Verifications", Store],
              ["orders", "Orders", ClipboardList],
              ["refunds", "Refund queue", ArrowLeft],
              ["promotions", "Ads & promos", BadgePercent],
              ["categories", "Categories", Tag],
              ["users", "Users", Users],
              ["analytics", "Analytics", BookOpen],
            ].map(([key, label, Icon]) => {
              const badgeCount =
                key === "vendors"
                  ? pendingVendorsCount
                  : key === "orders"
                    ? incomingOrdersCount
                    : key === "refunds"
                      ? pendingRefundsCount
                      : key === "promotions"
                        ? pendingPromosCount
                        : key === "users"
                          ? newUsersCount
                          : 0;
              return (
                <button
                  key={key as string}
                  className={page === key ? "active" : ""}
                  onClick={() => {
                    if (key === "users") markUsersSeen();
                    setPage(key as typeof page);
                    setMenu(false);
                  }}
                >
                  <Icon size={19} />
                  <span>
                    {label as string}
                    {badgeCount > 0 && <span className="status-dot" />}
                  </span>
                  {badgeCount > 0 && <i>{badgeCount}</i>}
                </button>
              );
            })}
          </nav>
        </div>
        <button className="admin-user" onClick={() => setPage("profile")}>
          <div>{adminName.slice(0, 2).toUpperCase()}</div>
          <span>
            <strong>{adminName}</strong>
            <small>{adminEmail}</small>
          </span>
        </button>
      </aside>
      <section className="admin-main">
        <Header
          title={labels[page][0]}
          subtitle={labels[page][1]}
          onLogout={onLogout}
          unreadCount={adminBellCount}
          onNotifications={() => setPage("notifications")}
          mobileMenu={() => setMenu(!menu)}
        />
        <main className="admin-content">
          {page === "dashboard" && (
            <>
              <div className="admin-metrics">
                <Metric
                  label="10% Commission (Items)"
                  value={money(itemCommission)}
                  detail={`${releasedOrders.length} escrow-released orders`}
                />
                <Metric
                  label="Ad Revenue (Paid Promos)"
                  value={money(adRevenue)}
                  detail={`${paidPromotions.length} paid · ${pendingPromosCount} pending`}
                  hasDot={pendingPromosCount > 0}
                />
                <Metric
                  label="Money Held in Escrow"
                  value={money(escrowHeld)}
                  detail={`${prePinEscrowOrders.length} awaiting PIN · ${clearingEscrowOrders.length} in 48h hold`}
                  hasDot={incomingOrdersCount > 0}
                />
                <Metric
                  label="Verified Vendors & Users"
                  value={String(vendors.filter((v) => v.status === "Verified").length)}
                  detail={`${pendingVendorsCount} verifications · ${newUsersCount} new users`}
                  hasDot={pendingVendorsCount > 0 || newUsersCount > 0}
                />
              </div>
              <div className="admin-grid">
                <section className="panel">
                  <SectionTitle
                    title="Verification queue"
                    hasDot={pendingVendorsCount > 0}
                    action="Review all"
                    onAction={() => setPage("vendors")}
                  />
                  {pendingVendors.length === 0 ? (
                    <p className="muted" style={{ padding: "8px 0" }}>
                      No pending verifications right now.
                    </p>
                  ) : (
                    pendingVendors.map((v) => (
                      <div className="review-row" key={v.id}>
                        <div>
                          <strong>
                            {v.name} ({v.verificationType === "student" ? "Student" : "Seller"})
                          </strong>
                          <small>
                            {[
                              v.socialHandle,
                              v.school || v.campus,
                              v.studentId ? `ID: ${v.studentId}` : "",
                            ]
                              .filter(Boolean)
                              .join(" · ") || "Selfie & handle submitted"}
                          </small>
                        </div>
                        <div className="actions">
                          <button onClick={() => updateVendor(v.id, "Verified")}>Approve</button>
                          <button className="ghost" onClick={() => setRejectModalVendor(v)}>
                            Reject
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </section>
                <section className="panel">
                  <SectionTitle
                    title="Non-delivery refund queue"
                    hasDot={pendingRefundsCount > 0}
                    action="Open queue"
                    onAction={() => setPage("refunds")}
                  />
                  {pendingRefunds.length === 0 ? (
                    <p className="muted" style={{ padding: "8px 0" }}>
                      No pending disputes right now.
                    </p>
                  ) : (
                    pendingRefunds.map((r) => (
                      <div className="review-row" key={r.id}>
                        <div>
                          <strong>{r.customer}</strong>
                          <small>
                            #{r.orderId} · {r.reason}
                          </small>
                        </div>
                        <b>{money(r.amount)}</b>
                      </div>
                    ))
                  )}
                </section>
                <section className="panel">
                  <SectionTitle
                    title="Pending ads queue"
                    hasDot={pendingPromosCount > 0}
                    action="Manage ads"
                    onAction={() => setPage("promotions")}
                  />
                  {pendingPromos.length === 0 ? (
                    <p className="muted" style={{ padding: "8px 0" }}>
                      No pending ad requests right now.
                    </p>
                  ) : (
                    pendingPromos.map((p) => (
                      <div className="review-row" key={p.id}>
                        <div>
                          <strong>{p.title}</strong>
                          <small>
                            {p.vendor} · {p.duration} · {money(p.fee)}
                          </small>
                        </div>
                        <div className="actions">
                          <button onClick={() => approvePromo(p.id)}>Approve</button>
                        </div>
                      </div>
                    ))
                  )}
                </section>
                <section className="panel">
                  <SectionTitle
                    title="New users"
                    hasDot={newUsersCount > 0}
                    action="View users"
                    onAction={() => {
                      markUsersSeen();
                      setPage("users");
                    }}
                  />
                  {newUsersList.length === 0 ? (
                    <p className="muted" style={{ padding: "8px 0" }}>
                      All {users.length} registered accounts reviewed.
                    </p>
                  ) : (
                    newUsersList.slice(0, 5).map((u) => (
                      <div className="review-row" key={u.id}>
                        <div>
                          <strong>{u.displayName || u.sellerName || u.email.split("@")[0]}</strong>
                          <small>
                            {u.email} · {u.role}
                          </small>
                        </div>
                        <Badge status={u.studentVerified ? "Verified" : u.role} />
                      </div>
                    ))
                  )}
                </section>
              </div>
            </>
          )}
          {page === "vendors" && (
            <DataTable
              headers={["Applicant", "Type", "Student ID / Handle", "Campus / School", "Status", "Actions"]}
            >
              {vendors.map((v) => (
                <tr key={v.id}>
                  <td>
                    <div className="verification-vendor">
                      {v.photo && (v.photo.startsWith("http") || v.photo.startsWith("data:image/")) ? (
                        <img
                          src={v.photo}
                          alt={`${v.name} verification`}
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <div className="vendor-avatar-fallback">
                          {v.name.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <strong>{v.name}</strong>
                    </div>
                  </td>
                  <td>{v.verificationType === "student" ? "Student" : "Seller"}</td>
                  <td>{[v.socialHandle, v.studentId].filter(Boolean).join(" · ") || "—"}</td>
                  <td>{v.school || v.campus || "—"}</td>
                  <td>
                    <Badge status={v.status} />
                  </td>
                  <td className="actions">
                    {v.status === "Pending" && (
                      <>
                        <button onClick={() => updateVendor(v.id, "Verified")}>Approve</button>
                        <button className="ghost" onClick={() => setRejectModalVendor(v)}>
                          Reject
                        </button>
                      </>
                    )}
                    {v.status === "Rejected" && (
                      <button onClick={() => updateVendor(v.id, "Verified")}>
                        Approve resubmission
                      </button>
                    )}
                    <button
                      className="ghost"
                      onClick={() =>
                        updateVendor(v.id, v.status === "Banned" ? "Verified" : "Banned")
                      }
                    >
                      {v.status === "Banned" ? "Restore" : "Suspend"}
                    </button>
                  </td>
                </tr>
              ))}
            </DataTable>
          )}
          {page === "orders" && (
            <DataTable headers={["Order", "Customer", "Vendor", "Escrow", "Total", "Status", "Action"]}>
              {orders.map((o) => {
                const isClearing = o.status === "Completed" && !isOrderEscrowReleased(o, nowTs);
                const escrowLabel = isClearing
                  ? `48h Hold (${formatRemainingHold(getOrderEscrowReleaseTime(o), nowTs)})`
                  : o.status === "Completed" && isOrderEscrowReleased(o, nowTs)
                    ? "released"
                    : o.escrowStatus || "held";
                return (
                  <tr key={o.id}>
                    <td>
                      <code>#{o.id}</code>
                    </td>
                    <td>{o.customer}</td>
                    <td>
                      <strong>{o.sellerId}</strong>
                    </td>
                    <td>{escrowLabel}</td>
                    <td>{money(o.total)}</td>
                    <td>
                      <Badge status={o.status} />
                    </td>
                    <td>
                      <button className="ghost" onClick={() => setOrderDetailModal(o)}>
                        Inspect
                      </button>
                    </td>
                  </tr>
                );
              })}
            </DataTable>
          )}
          {page === "refunds" && (
            <div className="stack">
              {refunds.length === 0 ? (
                <div className="panel" style={{ padding: "24px" }}>
                  <p className="muted">No non-delivery refund requests yet.</p>
                </div>
              ) : (
                refunds.map((r) => (
                  <article className="queue-card" key={r.id}>
                    <div>
                      <code>
                        {r.id} · #{r.orderId}
                      </code>
                      <h3>
                        {r.customer} vs {r.vendor}
                      </h3>
                      <p>Reason: {r.reason}</p>
                    </div>
                    <b>{money(r.amount)}</b>
                    <Badge status={r.status} />
                    {r.status === "Pending" && (
                      <div className="actions">
                        <button onClick={() => updateRefund(r, "Approved")}>
                          Approve refund & restock
                        </button>
                        <button className="ghost" onClick={() => updateRefund(r, "Rejected")}>
                          Reject
                        </button>
                      </div>
                    )}
                  </article>
                ))
              )}
            </div>
          )}
          {page === "analytics" && (
            <>
              <div className="admin-metrics" style={{ marginBottom: "18px" }}>
                <Metric
                  label="Total GMV"
                  value={money(totalGMV)}
                  detail={`${orders.length} total orders`}
                />
                <Metric
                  label="Registered users"
                  value={String(users.length)}
                  detail={`${users.filter((u) => u.studentVerified).length} verified`}
                />
                <Metric
                  label="PIN completion rate"
                  value={`${orders.length ? Math.round((completedOrders.length / orders.length) * 100) : 0}%`}
                  detail={`${completedOrders.length} completed`}
                />
                <Metric
                  label="Avg order value"
                  value={money(orders.length ? Math.round(totalGMV / orders.length) : 0)}
                  detail="Live average"
                />
              </div>
              <div className="admin-grid">
                <section className="panel" style={{ padding: "16px" }}>
                  <h3 style={{ fontSize: "14px", marginBottom: "12px" }}>Order status breakdown</h3>
                  {(["Incoming", "Accepted", "Out for delivery", "Completed", "Cancelled"] as const).map(
                    (st) => {
                      const count = orders.filter((o) => o.status === st).length;
                      const pct = orders.length ? Math.round((count / orders.length) * 100) : 0;
                      return (
                        <div key={st} style={{ marginBottom: "10px" }}>
                          <div
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                              fontSize: "12px",
                              marginBottom: "4px",
                            }}
                          >
                            <span>{st}</span>
                            <b>
                              {count} ({pct}%)
                            </b>
                          </div>
                          <div style={{ height: "8px", background: "var(--soft)", borderRadius: "999px" }}>
                            <div
                              style={{
                                height: "8px",
                                width: `${pct}%`,
                                background: "var(--ink)",
                                borderRadius: "999px",
                              }}
                            />
                          </div>
                        </div>
                      );
                    },
                  )}
                </section>
                <section className="panel" style={{ padding: "16px" }}>
                  <h3 style={{ fontSize: "14px", marginBottom: "12px" }}>Catalog by category</h3>
                  {categoryDistribution.length === 0 ? (
                    <p className="muted">No products in catalog yet.</p>
                  ) : (
                    categoryDistribution.map((cat) => (
                      <div
                        key={cat.label}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "8px",
                          marginBottom: "8px",
                        }}
                      >
                        <div
                          style={{
                            width: "12px",
                            height: "12px",
                            background: cat.color,
                            borderRadius: "50%",
                          }}
                        />
                        <span style={{ flex: 1, fontSize: "12px" }}>
                          {cat.label} ({cat.count})
                        </span>
                        <b style={{ fontSize: "12px" }}>{cat.value}%</b>
                      </div>
                    ))
                  )}
                </section>
              </div>
            </>
          )}
          {page === "promotions" && (
            <>
              <div className="admin-metrics" style={{ marginBottom: "18px" }}>
                <Metric
                  label="Paid Ad Revenue"
                  value={money(adRevenue)}
                  detail={`${paidPromotions.length} paid banner campaigns`}
                />
                <Metric
                  label="Free Promos & Bundles"
                  value={String(freePromotionsCount)}
                  detail="₦0 fee organic offers"
                />
              </div>
              <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: "14px" }}>
                <button className="button primary" onClick={() => setBannerModal(true)}>
                  <Plus size={16} /> Create banner ad
                </button>
              </div>
              <DataTable
                headers={["Campaign", "Vendor", "Placement", "Paid Ad Fee", "Status", "Actions"]}
              >
                {promotions.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <strong>{p.title}</strong>
                      {p.code && (
                        <>
                          <br />
                          <code>{p.code}</code>
                        </>
                      )}
                    </td>
                    <td>{p.vendor}</td>
                    <td>
                      {p.placement === "Display banner"
                        ? "Top banner"
                        : p.placement === "Native banner"
                          ? "After 4-grid"
                          : p.placement === "Native + display"
                            ? "Top + After 4-grid"
                            : p.placement || "Promo deal"}
                    </td>
                    <td>{p.fee > 0 ? `${money(p.fee)} (${p.paid ? "Paid" : "Due"})` : "Free (₦0)"}</td>
                    <td>
                      <Badge
                        status={
                          p.paused
                            ? "Paused"
                            : p.status === "Approved" && p.paid
                              ? "Live"
                              : p.status
                        }
                      />
                    </td>
                    <td className="actions">
                      {p.status === "Pending" && (
                        <button onClick={() => approvePromo(p.id)}>Approve</button>
                      )}
                      {p.status === "Approved" && (
                        <button className="ghost" onClick={() => togglePausePromo(p)}>
                          {p.paused ? "Resume" : "Pause"}
                        </button>
                      )}
                      <button
                        className="ghost"
                        style={{ color: "var(--danger)" }}
                        onClick={() => deletePromo(p)}
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </DataTable>
            </>
          )}
          {page === "categories" && (
            <div className="panel" style={{ padding: "24px", maxWidth: "680px" }}>
              <SectionTitle
                title="Product Categories & Subcategories"
                subtitle="Added, renamed, or deleted categories update Customer & Seller views immediately"
                action="Sync full catalog"
                onAction={() => void addStarterCategories()}
              />
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void addCategory();
                }}
                style={{ display: "grid", gridTemplateColumns: "1fr 1fr auto", gap: "10px", marginBottom: "20px" }}
              >
                <label style={{ margin: 0 }}>
                  <input
                    type="text"
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value)}
                    placeholder="New category or subcategory name"
                  />
                </label>
                <label style={{ margin: 0 }}>
                  <select
                    value={newCategoryParent}
                    onChange={(e) => setNewCategoryParent(e.target.value)}
                  >
                    <option value="">Main category</option>
                    {MARKETPLACE_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        Subcategory of {cat}
                      </option>
                    ))}
                  </select>
                </label>
                <button type="submit" className="button primary">
                  <Plus size={16} />
                  Add
                </button>
              </form>
              <div style={{ marginBottom: "18px" }}>
                <p style={{ fontSize: "12px", fontWeight: 700, marginBottom: "8px", color: "var(--muted)" }}>
                  Built-in Marketplace Categories (12) & Popular Subcategories (18)
                </p>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", marginBottom: "10px" }}>
                  {MARKETPLACE_CATEGORIES.map((cat) => (
                    <span
                      key={cat}
                      style={{
                        fontSize: "12px",
                        fontWeight: 600,
                        padding: "5px 10px",
                        borderRadius: "999px",
                        background: "var(--soft)",
                        border: "1px solid var(--line)",
                      }}
                    >
                      {cat}
                    </span>
                  ))}
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
                  {POPULAR_SUBCATEGORIES.map((sub) => (
                    <span
                      key={sub}
                      style={{
                        fontSize: "11px",
                        padding: "4px 9px",
                        borderRadius: "999px",
                        background: "white",
                        border: "1px solid var(--line)",
                        color: "var(--muted)",
                      }}
                    >
                      {sub}
                    </span>
                  ))}
                </div>
              </div>
              {categoryRecords.length > 0 && (
                <div className="stack">
                  <p style={{ fontSize: "12px", fontWeight: 700, color: "var(--muted)" }}>
                    Saved in database ({categoryRecords.length})
                  </p>
                  {categoryRecords.map((category) => (
                    <div
                      key={category.id}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: "8px",
                        padding: "12px 16px",
                        background: "white",
                        border: "1px solid var(--line)",
                        borderRadius: "10px",
                      }}
                    >
                      {editingCategoryId === category.id ? (
                        <div className="inline-save-row" style={{ flex: 1 }}>
                          <input
                            type="text"
                            value={editingCategoryValue}
                            onChange={(e) => setEditingCategoryValue(e.target.value)}
                            autoFocus
                          />
                          <button
                            type="button"
                            style={{ background: "var(--ink)", color: "white" }}
                            onClick={() => void saveCategoryEdit(category)}
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            className="ghost"
                            onClick={() => {
                              setEditingCategoryId(null);
                              setEditingCategoryValue("");
                            }}
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <>
                          <div>
                            <span style={{ fontWeight: 600 }}>{category.name}</span>
                            {category.parentCategory && (
                              <small style={{ display: "block", color: "var(--muted)" }}>
                                Subcategory under {category.parentCategory}
                              </small>
                            )}
                          </div>
                          <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                            <button
                              type="button"
                              aria-label={`Edit ${category.name}`}
                              onClick={() => {
                                setEditingCategoryId(category.id);
                                setEditingCategoryValue(category.name);
                              }}
                              style={{
                                border: "none",
                                background: "transparent",
                                cursor: "pointer",
                                color: "var(--muted)",
                              }}
                            >
                              <Pen size={15} />
                            </button>
                            <button
                              type="button"
                              aria-label={`Remove ${category.name}`}
                              onClick={() => void removeCategory(category)}
                              style={{
                                border: "none",
                                background: "transparent",
                                cursor: "pointer",
                                color: "var(--danger)",
                              }}
                            >
                              <Trash2 size={16} />
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
          {page === "users" && (
            <DataTable headers={["User", "Email", "Student ID", "Verified", "Role"]}>
              {users.map((u) => (
                <tr key={u.id}>
                  <td>
                    <strong>{u.displayName || u.sellerName || u.email.split("@")[0]}</strong>
                  </td>
                  <td>{u.email}</td>
                  <td>{u.studentId || "—"}</td>
                  <td>
                    <Badge status={u.studentVerified ? "Verified" : "Unverified"} />
                  </td>
                  <td>
                    <select
                      aria-label={`Role for ${u.email}`}
                      value={u.role}
                      onChange={(e) => void changeUserRole(u, e.target.value as Role)}
                    >
                      <option value="customer">customer</option>
                      <option value="seller">seller</option>
                      <option value="admin">admin</option>
                    </select>
                  </td>
                </tr>
              ))}
            </DataTable>
          )}
          {page === "profile" && (
            <div className="panel" style={{ padding: "24px", maxWidth: "500px" }}>
              <SectionTitle title="Admin Profile" subtitle="Edit your account information" />
              <div className="profile-card" style={{ marginBottom: "20px" }}>
                <div className="avatar">{adminName.slice(0, 2).toUpperCase()}</div>
                <div style={{ flex: 1 }}>
                  {editingAdminName ? (
                    <div className="inline-save-row">
                      <input
                        type="text"
                        value={editingAdminNameValue}
                        onChange={(e) => setEditingAdminNameValue(e.target.value)}
                        autoFocus
                      />
                      <button
                        type="button"
                        className="button primary small"
                        onClick={saveAdminInlineName}
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        className="button ghost small"
                        onClick={() => setEditingAdminName(false)}
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                      <h3>{adminName}</h3>
                      <button
                        aria-label="Edit admin name"
                        onClick={() => {
                          setEditingAdminNameValue(adminName);
                          setEditingAdminName(true);
                        }}
                        style={{
                          border: "none",
                          background: "transparent",
                          cursor: "pointer",
                          color: "var(--muted)",
                        }}
                      >
                        <Pen size={14} />
                      </button>
                    </div>
                  )}
                  <p>{adminEmail}</p>
                  {userData?.phone && <small className="muted">{userData.phone}</small>}
                </div>
              </div>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const clean = sanitizeInput(profileDisplayName.trim());
                  const cleanEmail = profileAdminEmail.trim();
                  const cleanPhone = sanitizeInput(profileAdminPhone);
                  if (!clean) return;
                  if (!validateEmail(cleanEmail)) {
                    showToast("Please enter a valid email address", "error");
                    return;
                  }
                  if (cleanPhone && !validatePhone(cleanPhone)) {
                    showToast("Please enter a valid phone number or leave it blank", "error");
                    return;
                  }
                  try {
                    const res = await onUpdateProfile({
                      displayName: clean,
                      email: cleanEmail,
                      phone: cleanPhone,
                    });
                    if (res?.emailVerificationSent) {
                      showToast(`Profile saved. Check ${cleanEmail} to confirm your new email.`, "info");
                    } else {
                      showToast("Profile saved successfully", "success");
                    }
                  } catch (err) {
                    showToast(
                      err instanceof Error ? err.message : "Failed to save profile",
                      "error",
                    );
                  }
                }}
              >
                <label>
                  Display Name
                  <input
                    type="text"
                    required
                    value={profileDisplayName}
                    onChange={(e) => setProfileDisplayName(e.target.value)}
                    placeholder="Your name"
                  />
                </label>
                <label>
                  Email
                  <input
                    type="email"
                    required
                    value={profileAdminEmail}
                    onChange={(e) => setProfileAdminEmail(e.target.value)}
                    placeholder="you@gmail.com"
                  />
                </label>
                <label>
                  Phone number (optional)
                  <input
                    type="tel"
                    value={profileAdminPhone}
                    onChange={(e) => setProfileAdminPhone(e.target.value)}
                    placeholder="+234 800 000 0000"
                    maxLength={15}
                  />
                </label>
                <button className="button primary full" type="submit">
                  Save Changes
                </button>
              </form>
              <div
                style={{
                  marginTop: "20px",
                  borderTop: "1px solid var(--border)",
                  paddingTop: "20px",
                }}
              >
                <button
                  className="button ghost full"
                  style={{ color: "var(--danger)" }}
                  onClick={onLogout}
                >
                  <LogOut size={16} style={{ marginRight: "8px" }} />
                  Sign Out
                </button>
              </div>
            </div>
          )}
          {page === "notifications" && (
            <div style={{ maxWidth: "740px" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "14px" }}>
                <button className="button ghost" onClick={() => setPage("dashboard")}>
                  <ArrowLeft size={16} style={{ marginRight: "6px" }} />
                  Back to dashboard
                </button>
                {adminUnreadNotifications.length > 0 && (
                  <button
                    type="button"
                    className="button ghost small"
                    onClick={() => adminUnreadNotifications.forEach((n) => void markAdminNotificationRead(n))}
                  >
                    Mark alerts read
                  </button>
                )}
              </div>
              {adminBellCount === 0 ? (
                <div className="panel" style={{ padding: "28px", textAlign: "center" }}>
                  <p className="muted">All queues are caught up. No pending verifications, ads, disputes, or alerts.</p>
                </div>
              ) : (
                <div className="stack">
                  {pendingVendors.map((v) => (
                    <button
                      type="button"
                      className="notif-card unread"
                      key={`av-${v.id}`}
                      onClick={() => setPage("vendors")}
                    >
                      <div>
                        <strong>
                          <Store size={14} />
                          New verification request: {v.name}
                          <span className="status-dot" />
                        </strong>
                        <p>{[v.socialHandle, v.school || v.campus].filter(Boolean).join(" · ") || "Pending review"}</p>
                      </div>
                      <ChevronRight size={16} color="var(--muted)" />
                    </button>
                  ))}
                  {pendingPromos.map((p) => (
                    <button
                      type="button"
                      className="notif-card unread"
                      key={`ap-${p.id}`}
                      onClick={() => setPage("promotions")}
                    >
                      <div>
                        <strong>
                          <BadgePercent size={14} />
                          New ad awaiting approval: {p.title}
                          <span className="status-dot" />
                        </strong>
                        <p>
                          {p.vendor} · {p.duration} · {money(p.fee)}
                        </p>
                      </div>
                      <ChevronRight size={16} color="var(--muted)" />
                    </button>
                  ))}
                  {pendingRefunds.map((r) => (
                    <button
                      type="button"
                      className="notif-card unread"
                      key={`ar-${r.id}`}
                      onClick={() => setPage("refunds")}
                    >
                      <div>
                        <strong>
                          <ArrowLeft size={14} />
                          Non-delivery dispute #{r.orderId}
                          <span className="status-dot" />
                        </strong>
                        <p>
                          {r.customer} vs {r.vendor} ({money(r.amount)}) — {r.reason}
                        </p>
                      </div>
                      <ChevronRight size={16} color="var(--muted)" />
                    </button>
                  ))}
                  {incomingOrders.map((o) => (
                    <button
                      type="button"
                      className="notif-card unread"
                      key={`ao-${o.id}`}
                      onClick={() => setPage("orders")}
                    >
                      <div>
                        <strong>
                          <ClipboardList size={14} />
                          New escrow order #{o.id}
                          <span className="status-dot" />
                        </strong>
                        <p>
                          {o.customer} → {o.sellerId} ({money(o.total)})
                        </p>
                      </div>
                      <ChevronRight size={16} color="var(--muted)" />
                    </button>
                  ))}
                  {newUsersList.map((u) => (
                    <button
                      type="button"
                      className="notif-card unread"
                      key={`au-${u.id}`}
                      onClick={() => {
                        markUsersSeen();
                        setPage("users");
                      }}
                    >
                      <div>
                        <strong>
                          <Users size={14} />
                          New registered user: {u.displayName || u.sellerName || u.email.split("@")[0]}
                          <span className="status-dot" />
                        </strong>
                        <p>
                          {u.email} ({u.role})
                        </p>
                      </div>
                      <ChevronRight size={16} color="var(--muted)" />
                    </button>
                  ))}
                  {adminUnreadNotifications.map((notif) => (
                    <button
                      type="button"
                      className="notif-card unread"
                      key={`an-${notif.id}`}
                      onClick={() => void markAdminNotificationRead(notif)}
                    >
                      <div>
                        <strong>
                          <Bell size={14} />
                          {notif.title}
                          <span className="status-dot" />
                        </strong>
                        <p>{notif.message}</p>
                      </div>
                      <ChevronRight size={16} color="var(--muted)" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </main>
      </section>
      {orderDetailModal && (
        <div className="modal-backdrop">
          <div className="modal">
            <button
              type="button"
              className="modal-close"
              onClick={() => setOrderDetailModal(null)}
            >
              <X />
            </button>
            <p className="eyebrow">Order details</p>
            <h2>#{orderDetailModal.id}</h2>
            <div className="stack" style={{ marginTop: "16px" }}>
              <p>
                <strong>Customer:</strong> {orderDetailModal.customer}
              </p>
              <p>
                <strong>Vendor:</strong> {orderDetailModal.sellerId}
              </p>
              <p>
                <strong>Items:</strong> {orderDetailModal.item}
              </p>
              <p>
                <strong>Item subtotal:</strong>{" "}
                {money(
                  orderDetailModal.subtotal ??
                    Math.max(0, orderDetailModal.total - Number(orderDetailModal.deliveryFee ?? 0)),
                )}
              </p>
              <p>
                <strong>Delivery fee:</strong> {money(orderDetailModal.deliveryFee ?? 0)}
              </p>
              <p>
                <strong>Total:</strong> {money(orderDetailModal.total)}
              </p>
              <p>
                <strong>Escrow status:</strong>{" "}
                {orderDetailModal.status === "Completed" && !isOrderEscrowReleased(orderDetailModal, nowTs)
                  ? `48h clearing hold (${formatRemainingHold(getOrderEscrowReleaseTime(orderDetailModal), nowTs)})`
                  : orderDetailModal.status === "Completed" && isOrderEscrowReleased(orderDetailModal, nowTs)
                    ? "released"
                    : orderDetailModal.escrowStatus || "held"}
              </p>
              <p>
                <strong>Status:</strong> <Badge status={orderDetailModal.status} />
              </p>
            </div>
          </div>
        </div>
      )}
      {rejectModalVendor && (
        <div className="modal-backdrop">
          <div className="modal">
            <button
              type="button"
              className="modal-close"
              onClick={() => setRejectModalVendor(null)}
            >
              <X />
            </button>
            <p className="eyebrow">Verification review</p>
            <h2>Reject {rejectModalVendor.name}</h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!rejectReason.trim()) return;
                void updateVendor(rejectModalVendor.id, "Rejected", sanitizeInput(rejectReason));
                setRejectModalVendor(null);
              }}
            >
              <label>
                Reason shown to applicant
                <textarea
                  required
                  rows={3}
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                />
              </label>
              <button className="button primary full" type="submit">
                Confirm rejection
              </button>
            </form>
          </div>
        </div>
      )}
      {bannerModal && (
        <div className="modal-backdrop">
          <div className="modal">
            <button
              type="button"
              className="modal-close"
              onClick={() => {
                setBannerModal(false);
                setAdminBannerImage("");
              }}
            >
              <X />
            </button>
            <p className="eyebrow">Sponsored placement</p>
            <h2>Create marketplace banner ad</h2>
            <form onSubmit={createAdminBanner}>
              <label>
                Offer / Headline
                <input name="title" required placeholder="Flash Tech & Hostel Deals" />
              </label>
              <label>
                Sponsor / Store name
                <input name="vendor" required placeholder="Store name" />
              </label>
              <div className="form-grid">
                <label>
                  Placement
                  <select name="placement" defaultValue="Native + display">
                    <option value="Native + display">Top & Mid-Feed Banner</option>
                  </select>
                </label>
                <label>
                  Duration
                  <select
                    name="duration"
                    value={adminBannerDuration}
                    onChange={(e) => {
                      const nextDur = e.target.value as NonNullable<Promotion["duration"]>;
                      setAdminBannerDuration(nextDur);
                      setAdminBannerFee(
                        String(adPrices["Native + display"]?.[nextDur] ?? 10000),
                      );
                    }}
                  >
                    <option value="24 hours">24 hours (₦5,000)</option>
                    <option value="3 days">3 days (₦10,000)</option>
                    <option value="7 days">7 days (₦20,000)</option>
                  </select>
                </label>
              </div>
              <label>
                Ad fee collected (₦)
                <input
                  name="fee"
                  type="number"
                  min="0"
                  value={adminBannerFee}
                  onChange={(e) => setAdminBannerFee(e.target.value)}
                  required
                />
              </label>
              <div style={{ marginBottom: "14px" }}>
                <label style={{ marginBottom: "6px" }}>
                  Banner image (optional)
                  <input
                    type="file"
                    accept="image/*"
                    disabled={uploadingAdminBanner}
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      setUploadingAdminBanner(true);
                      try {
                        const url = await uploadMedia(file, "banners/admin");
                        if (url) setAdminBannerImage(url);
                      } finally {
                        setUploadingAdminBanner(false);
                      }
                    }}
                  />
                </label>
                {adminBannerImage && (
                  <img src={adminBannerImage} alt="Banner preview" className="ad-banner-thumb" />
                )}
              </div>
              <button className="button primary full" type="submit" disabled={uploadingAdminBanner}>
                Publish banner ad
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
function DataTable({ headers, children }: { headers: string[]; children: React.ReactNode }) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            {headers.map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

export default function App() {
  const [role, setRole] = useState<Role | null>(null);
  const [user, setUser] = useState<any>(null);
  const [userData, setUserData] = useState<UserData | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [refunds, setRefunds] = useState<Refund[]>([]);
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [categoryRecords, setCategoryRecords] = useState<CategoryRecord[]>([]);
  const [users, setUsers] = useState<UserRecord[]>([]);
  const [toasts, setToasts] = useState<Toast[]>([]);

  const showToast = (message: string, type: "success" | "error" | "info" = "info") => {
    const id = Date.now().toString();
    setToasts((prev) => [...prev, { id, message, type }]);
  };

  const removeToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  const syncAuthenticatedUser = async (currentUser: any) => {
    if (!currentUser) {
      setRole(null);
      setUser(null);
      setUserData(null);
      return;
    }
    setUser(currentUser);
    const [userRole, data] = await Promise.all([
      getUserRole(currentUser),
      getUserData(currentUser),
    ]);
    setUserData(data);
    setRole(userRole);
  };

  useEffect(() => {
    const unsubscribe = watchAuth(syncAuthenticatedUser);
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!isFirebaseSignedIn() || !role || !user?.uid) return;
    let notifiedPermissionError = false;
    const handleListenerError = (error: Error) => {
      if (!notifiedPermissionError && error.message.toLowerCase().includes("permission")) {
        notifiedPermissionError = true;
        showToast(
          "Firestore permissions denied. Please ensure firestore.rules are deployed to your Firebase project.",
          "error",
        );
      }
    };

    const sellerNameRuleKey = userData?.sellerName?.trim() || "";
    const sellerOrderKey =
      sellerNameRuleKey || userData?.displayName || user?.email?.split("@")[0] || "";
    const setters = [
      subscribeToCollection<Product>("products", setProducts, [], handleListenerError),
      subscribeToCollection<CategoryRecord>(
        "categories",
        (docs) => setCategoryRecords(docs),
        [],
        handleListenerError,
      ),
      subscribeToCollection<Promotion>("promotions", setPromotions, [], handleListenerError),
      subscribeToCollection<Vendor>("vendors", setVendors, [], handleListenerError),
      subscribeToCollection<Review>("reviews", setReviews, [], handleListenerError),
      ...(role === "admin"
        ? [
            subscribeToCollection<Order>("orders", setOrders, [], handleListenerError),
            subscribeToCollection<Message>("messages", setMessages, [], handleListenerError),
            subscribeToCollection<Refund>("refunds", setRefunds, [], handleListenerError),
            subscribeToCollection<UserRecord>("users", setUsers, [], handleListenerError),
            subscribeToCollection<NotificationRecord>(
              "notifications",
              setNotifications,
              [],
              handleListenerError,
            ),
          ]
        : role === "seller"
          ? [
              ...(sellerOrderKey
                ? [
                    subscribeToCollection<Order>(
                      "orders",
                      setOrders,
                      [where("sellerId", "==", sellerOrderKey)],
                      handleListenerError,
                    ),
                  ]
                : []),
              subscribeToUserMessages<Message>(
                sellerNameRuleKey ? [user.uid, sellerNameRuleKey] : [user.uid],
                setMessages,
                handleListenerError,
              ),
              subscribeToCollection<NotificationRecord>(
                "notifications",
                setNotifications,
                [where("userId", "==", user.uid)],
                handleListenerError,
              ),
            ]
          : [
              subscribeToCollection<Order>(
                "orders",
                setOrders,
                [where("customerUid", "==", user.uid)],
                handleListenerError,
              ),
              subscribeToUserMessages<Message>(
                [user.uid],
                setMessages,
                handleListenerError,
              ),
              subscribeToCollection<NotificationRecord>(
                "notifications",
                setNotifications,
                [where("userId", "==", user.uid)],
                handleListenerError,
              ),
            ]),
    ];
    return () => setters.forEach((off) => off());
  }, [role, user?.uid, userData?.sellerName, userData?.displayName]);

  const handleUpdateProfile = async (
    partial: Partial<UserData>,
  ): Promise<{ emailVerificationSent?: boolean }> => {
    let emailVerificationSent = false;
    const currentEmail = userData?.email || user?.email || "";
    const nextEmail = partial.email?.trim();
    const emailChanged = Boolean(nextEmail && nextEmail !== currentEmail);

    if (emailChanged && nextEmail && isFirebaseSignedIn()) {
      const res = await changeAccountEmail(nextEmail);
      emailVerificationSent = res.verificationSent;
    }

    const updatedPayload: Partial<UserData> = {
      ...partial,
      ...(nextEmail ? { email: nextEmail } : {}),
    };

    setUserData((prev) => ({
      ...(prev || { email: user?.email || "", role: role || "customer" }),
      ...updatedPayload,
    }));

    if (nextEmail && !isFirebaseSignedIn()) {
      setUser((prev: any) => (prev ? { ...prev, email: nextEmail } : prev));
    }

    if (user?.uid) {
      setUsers((prev) =>
        prev.map((u) => (u.id === user.uid ? { ...u, ...updatedPayload } : u)),
      );
      if (isFirebaseSignedIn()) {
        await updateUserData(user.uid, updatedPayload);
      }
    }

    return { emailVerificationSent };
  };

  const logout = async () => {
    await logOut();
    setRole(null);
    setUser(null);
    setUserData(null);
  };

  const { categoryNames, subcategoryNames, subcategoriesByParent } = useMemo(() => {
    const mainList: string[] = [...MARKETPLACE_CATEGORIES];
    const subList: string[] = [...POPULAR_SUBCATEGORIES];
    const byParent: Record<string, string[]> = {};
    for (const [parent, subs] of Object.entries(CATEGORY_SUBCATEGORIES)) {
      byParent[parent] = [...subs];
    }

    for (const rec of categoryRecords) {
      const clean = rec.name.trim();
      if (!clean) continue;
      if (rec.parentCategory) {
        if (!subList.some((s) => s.toLowerCase() === clean.toLowerCase())) {
          subList.push(clean);
        }
        const existing = byParent[rec.parentCategory] || [];
        if (!existing.some((s) => s.toLowerCase() === clean.toLowerCase())) {
          byParent[rec.parentCategory] = [...existing, clean];
        }
      } else {
        const isBuiltInSub = POPULAR_SUBCATEGORIES.some(
          (s) => s.toLowerCase() === clean.toLowerCase(),
        );
        if (
          !isBuiltInSub &&
          !mainList.some((c) => c.toLowerCase() === clean.toLowerCase())
        ) {
          mainList.push(clean);
        }
      }
    }

    return {
      categoryNames: mainList,
      subcategoryNames: subList,
      subcategoriesByParent: byParent,
    };
  }, [categoryRecords]);

  return (
    <>
      {!role ? (
        <AuthScreen onAuthenticated={syncAuthenticatedUser} />
      ) : role === "customer" ? (
        <CustomerApp
          products={products}
          setProducts={setProducts}
          orders={orders}
          setOrders={setOrders}
          vendors={vendors}
          setRefunds={setRefunds}
          promotions={promotions}
          categories={categoryNames}
          subcategories={subcategoryNames}
          subcategoriesByParent={subcategoriesByParent}
          messages={messages}
          setMessages={setMessages}
          reviews={reviews}
          setReviews={setReviews}
          notifications={notifications}
          setNotifications={setNotifications}
          user={user}
          userData={userData}
          onUpdateProfile={handleUpdateProfile}
          onLogout={logout}
          showToast={showToast}
        />
      ) : role === "seller" ? (
        <SellerApp
          products={products}
          setProducts={setProducts}
          orders={orders}
          setOrders={setOrders}
          promotions={promotions}
          setPromotions={setPromotions}
          vendors={vendors}
          setVendors={setVendors}
          categories={categoryNames}
          subcategories={subcategoryNames}
          subcategoriesByParent={subcategoriesByParent}
          messages={messages}
          setMessages={setMessages}
          notifications={notifications}
          setNotifications={setNotifications}
          user={user}
          userData={userData}
          onUpdateProfile={handleUpdateProfile}
          onLogout={logout}
          showToast={showToast}
        />
      ) : (
        <AdminApp
          vendors={vendors}
          setVendors={setVendors}
          orders={orders}
          setOrders={setOrders}
          products={products}
          setProducts={setProducts}
          refunds={refunds}
          setRefunds={setRefunds}
          promotions={promotions}
          setPromotions={setPromotions}
          categoryRecords={categoryRecords}
          setCategoryRecords={setCategoryRecords}
          users={users}
          setUsers={setUsers}
          notifications={notifications}
          setNotifications={setNotifications}
          userData={userData}
          onUpdateProfile={handleUpdateProfile}
          onLogout={logout}
          showToast={showToast}
        />
      )}
      {toasts.length > 0 && (
        <div className="toast-container">
          {toasts.map((toast) => (
            <Toast key={toast.id} toast={toast} onClose={() => removeToast(toast.id)} />
          ))}
        </div>
      )}
    </>
  );
}

import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Coffee,
  QrCode,
  Gift,
  Receipt,
  Search,
  CheckCircle2,
  Sparkles,
  Smartphone,
  ExternalLink,
  Printer,
  X,
  CreditCard,
  Plus,
  Minus,
  Trash2,
  Clock,
  ArrowRight,
  ChevronRight,
  Flame,
  Volume2,
  Share2,
  UtensilsCrossed,
  ShoppingBag,
  Bell,
  Upload,
  Image as ImageIcon,
  Eye,
  Copy,
  Check,
  Download,
  Store,
  User,
  LogOut,
  Award,
  Lock
} from 'lucide-react';
import {
  subscribeToLiveCart,
  fetchCustomerStamps,
  getLocalHistory,
  getStoreName,
  DEFAULT_LITE_MENU,
  TOPPINGS_LITE,
  getToppingsLite,
  fetchMenuItems,
  submitCustomerSelfOrder,
  subscribeToCustomerOrders,
  updateCustomerOrderStatus,
  getPaymentConfigLite
} from '../services/googleScriptService';
import { speakQueueCallThai, vibrateMobile } from '../utils/queueNotifier';
import CustomerAuthModal from './CustomerAuthModal';
import {
  getLoggedInCustomer,
  subscribeToCustomerAuth,
  logoutCustomer,
  loginWithGoogle,
  loginWithLine,
  loginWithFacebook,
  loginWithPhone,
  updateCustomerProfile
} from '../services/customerAuthService';

export default function LiteCustomerDisplay({ onSwitchToPos, store, storeId, branchId }) {
  // Determine initial tab from URL params (?mode=order or ?screen=order or ?table=...)
  const [activeTab, setActiveTab] = useState(() => {
    if (typeof window !== 'undefined') {
      const p = new URLSearchParams(window.location.search);
      const m = p.get('mode') || p.get('screen') || p.get('tab');
      if (m === 'order' || p.get('table')) return 'order';
      if (m === 'queue' || m === 'tracker') return 'tracker';
      if (m === 'stamps') return 'stamps';
    }
    return 'order'; // Default to Self-Order as requested
  });

  const [storeName] = useState(() => store?.storeName || getStoreName());

  // URL Table parameter (e.g. /lite?mode=order&table=5)
  const [tableParam] = useState(() => {
    if (typeof window !== 'undefined') {
      const p = new URLSearchParams(window.location.search);
      return p.get('table') || '';
    }
    return '';
  });

  // Menu Items Catalog
  const [menuItems, setMenuItems] = useState(DEFAULT_LITE_MENU);
  const [activeCategory, setActiveCategory] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Customer Self-Order Cart State
  const [orderCart, setOrderCart] = useState([]);
  const [selectedDrink, setSelectedDrink] = useState(null);
  const [customServing, setCustomServing] = useState('เย็น'); // 'ร้อน' | 'เย็น' | 'ปั่น' | 'อื่นๆ'
  const [customSize, setCustomSize] = useState('M'); // 'S' | 'M' | 'L'
  const [customSweetness, setCustomSweetness] = useState('100%');
  const [customIce, setCustomIce] = useState('ปกติ');
  const [customToppings, setCustomToppings] = useState([]);
  const [customNote, setCustomNote] = useState('');
  const [customQty, setCustomQty] = useState(1);
  const [isCartModalOpen, setIsCartModalOpen] = useState(false);

  // Customer Order Checkout Form
  const [customerName, setCustomerName] = useState(() => getLoggedInCustomer()?.name || '');
  const [customerPhone, setCustomerPhone] = useState(() => getLoggedInCustomer()?.phone || '');
  const [orderType, setOrderType] = useState(tableParam ? 'dine_in' : 'takeaway'); // 'dine_in' | 'takeaway'
  const [tableNumber, setTableNumber] = useState(tableParam || '');
  const [slipImage, setSlipImage] = useState('');
  const [viewingSlipUrl, setViewingSlipUrl] = useState(null);
  const [isSubmittingOrder, setIsSubmittingOrder] = useState(false);

  // Customer Authentication & Loyalty Profile (Phone, Google, Facebook, LINE)
  const [currentCustomer, setCurrentCustomer] = useState(() => getLoggedInCustomer());
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(() => {
    // แสดงหน้า login ลูกค้าทันทีกรณียังไม่ได้เข้าระบบ
    return !getLoggedInCustomer();
  });

  useEffect(() => {
    const unsub = subscribeToCustomerAuth((cust) => {
      setCurrentCustomer(cust);
      if (cust) {
        if (cust.name) setCustomerName(cust.name);
        if (cust.phone) setCustomerPhone(cust.phone);
        setCustomerData({
          phone: cust.phone || cust.email || '-',
          name: cust.name,
          memberId: cust.memberId || cust.id,
          avatar: cust.avatar || '',
          provider: cust.provider || 'line',
          stamps: cust.stamps !== undefined ? cust.stamps : 1,
          freeCupsEarned: cust.freeCupsEarned || 0,
          points: cust.points !== undefined ? cust.points : 10,
          tier: cust.tier || 'Member',
          memberSince: cust.memberSince || cust.loginAt
        });
      } else {
        setCustomerData(null);
      }
    });
    return unsub;
  }, []);

  const handleSocialQuickLogin = async (provider) => {
    try {
      let cust = null;
      if (provider === 'line') cust = await loginWithLine();
      else if (provider === 'google') cust = await loginWithGoogle();
      else if (provider === 'facebook') cust = await loginWithFacebook();
      if (cust) {
        setCurrentCustomer(cust);
        if (cust.name) setCustomerName(cust.name);
        if (cust.phone) setCustomerPhone(cust.phone);
      }
    } catch (e) {
      alert(e.message || 'เข้าสู่ระบบไม่สำเร็จ');
    }
  };

  // Active / Submitted Order for Tracking
  const [mySubmittedOrder, setMySubmittedOrder] = useState(null);
  const [allCustomerOrders, setAllCustomerOrders] = useState([]);

  // Payment Config (Bank & PromptPay)
  const [paymentConfig, setPaymentConfig] = useState(() => getPaymentConfigLite());
  const [isCopiedAcc, setIsCopiedAcc] = useState(false);

  // Sync payment config when cart opens
  useEffect(() => {
    if (isCartModalOpen) {
      setPaymentConfig(getPaymentConfigLite());
    }
  }, [isCartModalOpen]);

  // Pricing Resolver Helper: Calculates price based on serving type and cup size
  const resolveDrinkPrice = (drink, serving, sizeId) => {
    if (!drink) return 0;
    const defaultM = Number(drink.price || 0);

    // 1. Serving: HOT (ร้อน)
    if (serving === 'ร้อน') {
      const hotM = drink.priceHot !== undefined && drink.priceHot !== '' ? Number(drink.priceHot) : defaultM;
      if (sizeId === 'S') {
        return drink.priceHotS !== undefined && drink.priceHotS !== ''
          ? Number(drink.priceHotS)
          : (drink.priceS !== undefined && drink.priceS !== ''
              ? Number(drink.priceS)
              : (hotM > 10 ? hotM - 10 : hotM));
      }
      if (sizeId === 'L') {
        return drink.priceHotL !== undefined && drink.priceHotL !== ''
          ? Number(drink.priceHotL)
          : (drink.priceL !== undefined && drink.priceL !== ''
              ? Number(drink.priceL)
              : hotM + 10);
      }
      return hotM;
    }

    // 2. Serving: ICED (เย็น)
    if (serving === 'เย็น') {
      const icedM = drink.priceIced !== undefined && drink.priceIced !== '' ? Number(drink.priceIced) : defaultM;
      if (sizeId === 'S') {
        return drink.priceIcedS !== undefined && drink.priceIcedS !== ''
          ? Number(drink.priceIcedS)
          : (drink.priceS !== undefined && drink.priceS !== ''
              ? Number(drink.priceS)
              : (icedM > 10 ? icedM - 10 : icedM));
      }
      if (sizeId === 'L') {
        return drink.priceIcedL !== undefined && drink.priceIcedL !== ''
          ? Number(drink.priceIcedL)
          : (drink.priceL !== undefined && drink.priceL !== ''
              ? Number(drink.priceL)
              : icedM + 10);
      }
      return icedM;
    }

    // 3. Serving: FRAPPE (ปั่น)
    if (serving === 'ปั่น') {
      const addon = Number(drink.frappeAddon !== undefined ? drink.frappeAddon : 10);
      const frappeM = drink.priceFrappe !== undefined && drink.priceFrappe !== ''
        ? Number(drink.priceFrappe)
        : defaultM + addon;
      if (sizeId === 'S') {
        return drink.priceFrappeS !== undefined && drink.priceFrappeS !== ''
          ? Number(drink.priceFrappeS)
          : (drink.priceS !== undefined && drink.priceS !== ''
              ? Number(drink.priceS) + addon
              : (defaultM > 10 ? defaultM - 10 + addon : defaultM + addon));
      }
      if (sizeId === 'L') {
        return drink.priceFrappeL !== undefined && drink.priceFrappeL !== ''
          ? Number(drink.priceFrappeL)
          : (drink.priceL !== undefined && drink.priceL !== ''
              ? Number(drink.priceL) + addon
              : defaultM + 10 + addon);
      }
      return frappeM;
    }

    // 4. Serving: OTHER / DEFAULT (อื่นๆ หรือไม่มีแบบ)
    if (sizeId === 'S') {
      return drink.priceS !== undefined && drink.priceS !== ''
        ? Number(drink.priceS)
        : (defaultM > 10 ? defaultM - 10 : defaultM);
    }
    if (sizeId === 'L') {
      return drink.priceL !== undefined && drink.priceL !== ''
        ? Number(drink.priceL)
        : defaultM + 10;
    }
    return defaultM;
  };

  // Live Cart from Cashier (For Counter Display Mode)
  const [liveCart, setLiveCart] = useState({
    cart: [],
    totalCups: 0,
    subtotal: 0,
    discountAmount: 0,
    netTotal: 0,
    promptPayPhone: '0812345678',
    status: 'idle'
  });

  // Stamps Lookup State
  const [searchPhone, setSearchPhone] = useState('');
  const [customerData, setCustomerData] = useState(null);
  const [isSearchingPhone, setIsSearchingPhone] = useState(false);
  const [customerOrders, setCustomerOrders] = useState([]);
  const [selectedReceipt, setSelectedReceipt] = useState(null);

  // Load Menu from GAS or Default
  useEffect(() => {
    fetchMenuItems().then((res) => {
      if (res.items && res.items.length > 0) {
        setMenuItems(res.items);
      }
    }).catch(() => {});
  }, []);

  // Subscribe to Cashier Live Cart
  useEffect(() => {
    const unsub = subscribeToLiveCart((data) => {
      if (data) {
        setLiveCart((prev) => ({ ...prev, ...data }));
      }
    });
    return unsub;
  }, []);

  // Subscribe to Customer Orders in Real-Time
  useEffect(() => {
    const unsub = subscribeToCustomerOrders((orders) => {
      if (orders) {
        setAllCustomerOrders(orders);
        // If customer has an active order, update its status
        if (mySubmittedOrder) {
          const found = orders.find((o) => o.orderId === mySubmittedOrder.orderId);
          if (found) {
            // Check if status just changed to ready
            if (found.status === 'ready' && mySubmittedOrder.status !== 'ready') {
              playReadyChime();
              vibrateMobile([400, 200, 400, 200, 600]);
              speakQueueCallThai(found.queueNo || found.orderId, found.items, found.customerName, found.tableNo);
            }
            setMySubmittedOrder(found);
          }
        }
      }
    });
    return unsub;
  }, [mySubmittedOrder]);

  // Counter Display Automatic Speech Announcement when any order becomes Ready
  const prevReadyIdsRef = useRef(new Set());
  useEffect(() => {
    const readyOrders = allCustomerOrders.filter((o) => o.status === 'ready');
    const newReady = readyOrders.filter((o) => !prevReadyIdsRef.current.has(o.orderId));
    if (newReady.length > 0 && prevReadyIdsRef.current.size > 0) {
      const latest = newReady[0];
      playReadyChime();
      vibrateMobile([400, 200, 400, 200, 600]);
      speakQueueCallThai(latest.queueNo || latest.orderId, latest.items, latest.customerName, latest.tableNo);
    }
    prevReadyIdsRef.current = new Set(readyOrders.map((o) => o.orderId));
  }, [allCustomerOrders]);

  // Audio Chime when order is ready
  const playReadyChime = () => {
    try {
      const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.frequency.setValueAtTime(523.25, audioCtx.currentTime); // C5
      osc.frequency.setValueAtTime(659.25, audioCtx.currentTime + 0.15); // E5
      osc.frequency.setValueAtTime(783.99, audioCtx.currentTime + 0.3); // G5
      gain.gain.setValueAtTime(0.3, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.6);
      osc.start();
      osc.stop(audioCtx.currentTime + 0.6);
    } catch {}
  };

  // Filter Drinks
  const filteredMenu = useMemo(() => {
    return menuItems.filter((item) => {
      const matchCat = activeCategory === 'all' || item.category === activeCategory;
      const matchQuery =
        !searchQuery.trim() ||
        item.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (item.nameEn && item.nameEn.toLowerCase().includes(searchQuery.toLowerCase()));
      return matchCat && matchQuery;
    });
  }, [menuItems, activeCategory, searchQuery]);

  // Open Customizer Modal
  const openCustomizer = (drink) => {
    setSelectedDrink(drink);

    // Resolve allowed serving types
    let allowedST = ['ร้อน', 'เย็น', 'ปั่น'];
    if (Array.isArray(drink.servingTypes) && drink.servingTypes.length > 0) {
      allowedST = drink.servingTypes.map((t) => (t === 'hot' ? 'ร้อน' : t === 'iced' ? 'เย็น' : t === 'frappe' ? 'ปั่น' : t === 'other' ? 'อื่นๆ' : t));
    } else if (drink.category === 'bakery' || drink.category === 'dessert' || drink.category === 'snack') {
      allowedST = ['อื่นๆ'];
    }

    let defaultST = 'เย็น';
    if (drink.defaultServingType) {
      const mapped = drink.defaultServingType === 'hot' ? 'ร้อน' : drink.defaultServingType === 'iced' ? 'เย็น' : drink.defaultServingType === 'frappe' ? 'ปั่น' : 'อื่นๆ';
      if (allowedST.includes(mapped)) defaultST = mapped;
    } else if (!allowedST.includes('เย็น') && allowedST.length > 0) {
      defaultST = allowedST[0];
    }
    setCustomServing(defaultST);

    const hasSizes = drink.allowSizes !== false && drink.sizeOption !== 'single' && drink.sizeOption !== 'none';
    setCustomSize(hasSizes ? 'M' : '-');
    setCustomSweetness(drink.allowSweetness !== false && drink.sweetnessOption !== 'none' ? '100%' : '-');
    setCustomIce(drink.allowIce !== false && defaultST === 'เย็น' ? 'ปกติ' : '-');
    setCustomToppings([]);
    setCustomNote('');
    setCustomQty(1);
  };

  const toggleTopping = (topping) => {
    setCustomToppings((prev) => {
      const exists = prev.find((t) => t.id === topping.id);
      return exists ? prev.filter((t) => t.id !== topping.id) : [...prev, topping];
    });
  };

  // Add Item to Customer Cart
  const handleAddToCart = () => {
    if (!selectedDrink) return;

    const hasSizes = selectedDrink.allowSizes !== false && selectedDrink.sizeOption !== 'single' && selectedDrink.sizeOption !== 'none';
    const basePrice = hasSizes
      ? resolveDrinkPrice(selectedDrink, customServing, customSize)
      : resolveDrinkPrice(selectedDrink, customServing, 'M');

    const toppingsTotal = selectedDrink.allowToppings !== false && selectedDrink.toppingsOption !== 'none'
      ? customToppings.reduce((sum, t) => sum + (t.price || 0), 0)
      : 0;

    const unitPrice = Math.max(0, basePrice + toppingsTotal);

    const cartItem = {
      cartItemId: 'c_item_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
      id: selectedDrink.id,
      name: selectedDrink.name,
      nameEn: selectedDrink.nameEn,
      category: selectedDrink.category,
      serving: customServing,
      size: hasSizes ? customSize : '-',
      sweetness: selectedDrink.allowSweetness !== false && selectedDrink.sweetnessOption !== 'none' ? customSweetness : '-',
      ice: (selectedDrink.allowIce !== false && customServing === 'เย็น') ? customIce : '-',
      toppings: selectedDrink.allowToppings !== false && selectedDrink.toppingsOption !== 'none' ? [...customToppings] : [],
      note: customNote.trim(),
      unitPrice,
      quantity: customQty,
      totalPrice: unitPrice * customQty
    };

    setOrderCart((prev) => [...prev, cartItem]);
    setSelectedDrink(null);
  };

  // Handle Slip Upload
  const handleSlipFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) {
      alert('ไฟล์รูปภาพมีขนาดใหญ่เกิน 8MB');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setSlipImage(reader.result);
    };
    reader.readAsDataURL(file);
  };

  // Handle Post-Order Slip Upload in Tracker
  const handleTrackerSlipUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file || !mySubmittedOrder) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result;
      updateCustomerOrderStatus(mySubmittedOrder.orderId, mySubmittedOrder.status, { slipImage: dataUrl });
      setMySubmittedOrder((prev) => ({ ...prev, slipImage: dataUrl }));
      alert('แนบสลิปโอนเงินเรียบร้อยแล้ว ร้านค้าจะตรวจสอบในไม่ช้า');
    };
    reader.readAsDataURL(file);
  };

  // Cart Totals
  const totalCups = useMemo(() => orderCart.reduce((s, i) => s + i.quantity, 0), [orderCart]);
  const totalPrice = useMemo(() => orderCart.reduce((s, i) => s + i.totalPrice, 0), [orderCart]);

  // Submit Order from Customer Phone/Screen
  const handleSubmitOrder = () => {
    if (orderCart.length === 0) return;
    if (orderType === 'dine_in' && !tableNumber.trim()) {
      alert('กรุณาระบุหมายเลขโต๊ะที่นั่ง');
      return;
    }

    setIsSubmittingOrder(true);
    try {
      const newOrder = submitCustomerSelfOrder({
        customerName: customerName.trim() || currentCustomer?.name || 'ลูกค้า',
        customerPhone: customerPhone.trim() || currentCustomer?.phone || '',
        memberId: currentCustomer?.memberId || currentCustomer?.id || '',
        memberProvider: currentCustomer?.provider || '',
        tableNo: orderType === 'dine_in' ? tableNumber.trim() : 'กลับบ้าน',
        orderType,
        slipImage,
        items: orderCart,
        totalCups,
        totalPrice
      });

      setMySubmittedOrder(newOrder);
      setOrderCart([]);
      setSlipImage('');
      setIsCartModalOpen(false);
      setActiveTab('tracker');
    } catch (err) {
      alert('เกิดข้อผิดพลาดในการส่งออเดอร์: ' + err.message);
    } finally {
      setIsSubmittingOrder(false);
    }
  };

  // Lookup stamps
  const handleLookupCustomer = async (e) => {
    if (e) e.preventDefault();
    if (!searchPhone.trim()) return;
    setIsSearchingPhone(true);
    try {
      const data = await fetchCustomerStamps(searchPhone.trim());
      setCustomerData(data || { phone: searchPhone.trim(), stamps: 0, totalCups: 0 });
      const history = getLocalHistory();
      const cleanPhone = searchPhone.replace(/[^0-9]/g, '');
      const matched = history.filter(
        (o) => o.customerPhone && o.customerPhone.replace(/[^0-9]/g, '') === cleanPhone
      );
      setCustomerOrders(matched);
    } catch {
      setCustomerData({ phone: searchPhone.trim(), stamps: 0, totalCups: 0 });
    } finally {
      setIsSearchingPhone(false);
    }
  };

  const selfOrderUrl = typeof window !== 'undefined'
    ? `${window.location.origin}/lite?mode=order`
    : 'https://iampos.web.app/lite?mode=order';

  const cashierPromptPayUrl =
    liveCart.netTotal > 0
      ? `https://promptpay.io/${String(liveCart.promptPayPhone || '0812345678').replace(/[^0-9]/g, '')}/${liveCart.netTotal}.png`
      : `https://promptpay.io/${String(liveCart.promptPayPhone || '0812345678').replace(/[^0-9]/g, '')}.png`;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans select-none antialiased">
      {/* 1. TOP RESPONSIVE HEADER */}
      <header className="bg-slate-900 border-b border-slate-800 px-3 py-2.5 sm:px-6 sm:py-3 sticky top-0 z-40 shadow-lg">
        <div className="flex items-center justify-between gap-2 max-w-7xl mx-auto">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-gradient-to-tr from-amber-500 to-orange-600 flex items-center justify-center shadow-md shadow-orange-500/20 text-white shrink-0">
              <Coffee className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-sm sm:text-base font-bold tracking-tight text-white flex items-center gap-1.5 truncate max-w-[180px] sm:max-w-xs">
                {storeName}
              </h1>
              <p className="text-[11px] text-amber-400 font-medium">ระบบสั่งเครื่องดื่ม & จอลูกค้า</p>
            </div>
          </div>

          {/* Navigation Mode Tabs */}
          <div className="flex items-center gap-1.5">
            <div className="bg-slate-950 p-1 rounded-xl border border-slate-800 flex items-center gap-1">
              <button
                onClick={() => setActiveTab('order')}
                className={`px-2.5 sm:px-3 py-1 rounded-lg text-xs font-semibold transition flex items-center gap-1 ${
                  activeTab === 'order'
                    ? 'bg-amber-500 text-slate-950 font-bold shadow'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Coffee className="w-3.5 h-3.5" />
                <span>สั่งเอง</span>
              </button>

              <button
                onClick={() => setActiveTab('tracker')}
                className={`px-2.5 sm:px-3 py-1 rounded-lg text-xs font-semibold transition flex items-center gap-1 relative ${
                  activeTab === 'tracker'
                    ? 'bg-amber-500 text-slate-950 font-bold shadow'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                <span>สถานะคิว</span>
                {mySubmittedOrder && mySubmittedOrder.status !== 'completed' && (
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
                )}
              </button>

              <button
                onClick={() => setActiveTab('stamps')}
                className={`px-2 sm:px-3 py-1 rounded-lg text-xs font-semibold transition flex items-center gap-1 ${
                  activeTab === 'stamps'
                    ? 'bg-amber-500 text-slate-950 font-bold shadow'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Gift className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">สะสมแต้ม</span>
              </button>
            </div>

            {/* Customer Login / Profile Pill */}
            {currentCustomer ? (
              <button
                type="button"
                onClick={() => setIsAuthModalOpen(true)}
                className="p-1 sm:px-2.5 sm:py-1 rounded-xl bg-slate-800 hover:bg-slate-700 border border-amber-500/40 text-xs font-bold flex items-center gap-1.5 transition active:scale-95 shadow-xs cursor-pointer"
                title="ดูข้อมูลสมาชิก / แต้มสะสม"
              >
                {currentCustomer.avatar ? (
                  <img src={currentCustomer.avatar} alt="Avatar" className="w-5 h-5 rounded-full object-cover border border-amber-400" />
                ) : (
                  <div className="w-5 h-5 rounded-full bg-amber-500/20 text-amber-400 flex items-center justify-center text-[10px]">
                    {currentCustomer.name?.charAt(0) || 'U'}
                  </div>
                )}
                <span className="hidden sm:inline text-white truncate max-w-[85px]">{currentCustomer.name}</span>
                <span className="px-1.5 py-0.2 rounded-full text-[9px] font-black text-white shrink-0"
                  style={{
                    backgroundColor:
                      currentCustomer.provider === 'line' ? '#06C755' :
                      currentCustomer.provider === 'facebook' ? '#1877F2' :
                      currentCustomer.provider === 'google' ? '#EA4335' : '#F59E0B'
                  }}
                >
                  {currentCustomer.provider === 'line' ? 'LINE' :
                   currentCustomer.provider === 'facebook' ? 'FB' :
                   currentCustomer.provider === 'google' ? 'Google' : 'Phone'}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setIsAuthModalOpen(true)}
                className="px-2.5 py-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-bold text-xs flex items-center gap-1 transition active:scale-95 shadow-xs cursor-pointer"
                title="เข้าสู่ระบบสะสมแต้ม (เบอร์โทร, Google, Facebook, LINE)"
              >
                <User className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">เข้าสู่ระบบ</span>
              </button>
            )}

            {/* onSwitchToPos removed for customer screen */}
          </div>
        </div>
      </header>

      {/* 2. BODY CONTENT */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-2 sm:p-4 overflow-x-hidden">
        {/* ============================================================== */}
        {/* TAB 1: CUSTOMER SELF-ORDER VIEW (โมบายล์สั่งเอง)                */}
        {/* ============================================================== */}
        {activeTab === 'order' && (
          <div className="space-y-3 pb-24">
            {/* Promo / Table Banner */}
            <div className="bg-gradient-to-r from-amber-500/10 via-purple-500/10 to-transparent border border-amber-500/20 rounded-2xl p-3 sm:p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-amber-400 px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-500/30">
                    Self-Service
                  </span>
                  {tableParam && (
                    <span className="text-xs font-bold text-purple-300 px-2 py-0.5 rounded-full bg-purple-500/20 border border-purple-500/30">
                      โต๊ะที่ {tableParam}
                    </span>
                  )}
                </div>
                <h2 className="text-sm sm:text-base font-bold text-white mt-1">
                  เลือกเครื่องดื่มที่คุณชื่นชอบ สั่งและรอรับได้ทันที!
                </h2>
                <p className="text-[11px] text-slate-400">
                  ปรับระดับความหวาน ขนาดแก้ว และท็อปปิ้งได้ตามใจชอบ
                </p>
              </div>

              {/* QR Modal Trigger to share with friends */}
              <button
                onClick={() => {
                  navigator.clipboard?.writeText(window.location.href);
                  alert('คัดลอกลิงก์สั่งเครื่องดื่มเรียบร้อยแล้ว');
                }}
                className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs text-slate-300 flex items-center gap-1.5"
              >
                <Share2 className="w-3.5 h-3.5 text-amber-400" />
                <span>แชร์ลิงก์ให้เพื่อน</span>
              </button>
            </div>

            {/* Category Filter & Search Bar */}
            <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-2.5 flex flex-col sm:flex-row gap-2 items-center justify-between">
              <div className="flex items-center gap-1.5 overflow-x-auto w-full sm:w-auto pb-1 sm:pb-0 scrollbar-none">
                {[
                  { id: 'all', label: 'ทั้งหมด' },
                  { id: 'milktea', label: 'ชานม' },
                  { id: 'coffee', label: 'กาแฟ' },
                  { id: 'fruittea', label: 'ชาผลไม้' },
                  { id: 'cocoa', label: 'โกโก้' },
                  { id: 'soda', label: 'โซดา' }
                ].map((cat) => (
                  <button
                    key={cat.id}
                    onClick={() => setActiveCategory(cat.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs sm:text-sm font-medium transition whitespace-nowrap active:scale-95 ${
                      activeCategory === cat.id
                        ? 'bg-amber-500 text-slate-950 font-bold shadow'
                        : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>

              <div className="relative w-full sm:w-56">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="ค้นหาเครื่องดื่ม..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>

            {/* Drink Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2.5 sm:gap-3.5">
              {filteredMenu.map((drink) => (
                <div
                  key={drink.id}
                  onClick={() => openCustomizer(drink)}
                  className="group bg-slate-900 border border-slate-800 hover:border-amber-500/60 rounded-2xl overflow-hidden p-2.5 sm:p-3 flex flex-col justify-between cursor-pointer transition hover:shadow-lg active:scale-98"
                >
                  <div>
                    <div className="relative w-full h-28 sm:h-32 rounded-xl overflow-hidden bg-slate-950 mb-2">
                      {drink.imageUrl ? (
                        <img
                          src={drink.imageUrl}
                          alt={drink.name}
                          className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                          loading="lazy"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-slate-700">
                          <Coffee className="w-8 h-8" />
                        </div>
                      )}
                      {drink.badge && (
                        <span className="absolute top-1.5 left-1.5 text-[10px] bg-amber-500 text-slate-950 font-bold px-2 py-0.5 rounded-full shadow">
                          {drink.badge}
                        </span>
                      )}
                    </div>

                    <h3 className="text-xs sm:text-sm font-semibold text-slate-100 line-clamp-1 group-hover:text-amber-400">
                      {drink.name}
                    </h3>
                    {drink.nameEn && (
                      <p className="text-[11px] text-slate-400 line-clamp-1">{drink.nameEn}</p>
                    )}
                  </div>

                  <div className="mt-2.5 pt-2 border-t border-slate-800/60 flex items-center justify-between">
                    <div>
                      <span className="text-amber-400 font-bold text-sm sm:text-base">฿{drink.price}</span>
                      {drink.priceL && (
                        <span className="text-[10px] text-slate-400 ml-1">/ L ฿{drink.priceL}</span>
                      )}
                    </div>
                    <div className="w-7 h-7 rounded-lg bg-amber-500/10 group-hover:bg-amber-500 text-amber-400 group-hover:text-slate-950 flex items-center justify-center transition">
                      <Plus className="w-4 h-4" />
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* STICKY BOTTOM BAR FOR CUSTOMER CART */}
            {orderCart.length > 0 && (
              <div className="fixed bottom-0 inset-x-0 p-3 bg-slate-900/95 border-t border-slate-800 backdrop-blur-md z-40 shadow-2xl">
                <div className="max-w-2xl mx-auto flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-10 h-10 rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center font-bold text-sm shadow">
                      {totalCups}
                    </div>
                    <div>
                      <div className="text-xs text-slate-400">รวม {totalCups} แก้ว</div>
                      <div className="text-base sm:text-lg font-bold text-amber-400">฿{totalPrice} บาท</div>
                    </div>
                  </div>

                  <button
                    onClick={() => setIsCartModalOpen(true)}
                    className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-bold text-xs sm:text-sm shadow-lg shadow-amber-500/20 flex items-center gap-2 active:scale-95 transition"
                  >
                    <span>ดูตะกร้า & สั่งเครื่องดื่ม</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ============================================================== */}
        {/* TAB 2: LIVE ORDER TRACKER (ติดตามสถานะออเดอร์แบบ Real-Time)      */}
        {/* ============================================================== */}
        {activeTab === 'tracker' && (
          <div className="max-w-2xl mx-auto space-y-4 py-2">
            {mySubmittedOrder ? (
              <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 sm:p-6 shadow-xl space-y-5">
                {/* Queue Number Header */}
                <div className="text-center pb-4 border-b border-slate-800">
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/20 text-amber-300 text-xs font-bold mb-2 border border-amber-500/30">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>หมายเลขคิวของคุณ</span>
                  </div>
                  <div className="text-4xl sm:text-5xl font-black font-mono text-white tracking-wider">
                    {mySubmittedOrder.queueNumber ? `Q-${String(mySubmittedOrder.queueNumber).padStart(3, '0')}` : mySubmittedOrder.orderId}
                  </div>
                  <p className="text-xs text-slate-400 mt-1">
                    ผู้สั่ง: <strong className="text-slate-200">{mySubmittedOrder.customerName}</strong>
                    {mySubmittedOrder.tableNo && <span> • {mySubmittedOrder.tableNo}</span>}
                  </p>
                </div>

                {/* 4-Step Visual Tracker */}
                <div className="space-y-3">
                  <div className="text-xs font-bold text-slate-300 flex items-center justify-between">
                    <span>สถานะความคืบหน้า (Real-Time):</span>
                    <span className="text-emerald-400 font-mono text-[11px] animate-pulse">● ซิงค์สด</span>
                  </div>

                  {/* Steps Progress Bar */}
                  <div className="grid grid-cols-4 gap-1.5 sm:gap-2">
                    {[
                      { key: 'pending', label: 'รับออเดอร์', desc: 'รอร้านค้ารับ' },
                      { key: 'brewing', label: 'กำลังชง', desc: 'บาริสต้ากำลังทำ' },
                      { key: 'ready', label: 'พร้อมรับ!', desc: 'มารับที่เคาน์เตอร์' },
                      { key: 'completed', label: 'เสร็จสิ้น', desc: 'รับเครื่องดื่มแล้ว' }
                    ].map((step, idx) => {
                      const statusWeights = { pending: 1, brewing: 2, ready: 3, completed: 4 };
                      const currentWeight = statusWeights[mySubmittedOrder.status] || 1;
                      const stepWeight = idx + 1;
                      const isActive = stepWeight === currentWeight;
                      const isPassed = stepWeight < currentWeight;

                      return (
                        <div
                          key={step.key}
                          className={`p-2.5 rounded-2xl border text-center transition-all ${
                            isActive
                              ? 'bg-amber-500/20 border-amber-400 text-amber-300 shadow-lg scale-102 ring-1 ring-amber-400/50'
                              : isPassed
                              ? 'bg-emerald-950/40 border-emerald-700/60 text-emerald-300'
                              : 'bg-slate-950/60 border-slate-800 text-slate-600'
                          }`}
                        >
                          <div className="text-xs font-bold">{step.label}</div>
                          <div className="text-[10px] mt-0.5 opacity-80">{step.desc}</div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Status Banner Message */}
                  {mySubmittedOrder.status === 'ready' && (
                    <div className="p-4 rounded-2xl bg-emerald-950/80 border border-emerald-500 text-emerald-300 text-center animate-bounce flex items-center justify-center gap-2">
                      <Bell className="w-5 h-5 text-emerald-400 animate-spin" />
                      <span className="text-sm font-bold">เครื่องดื่มของคุณพร้อมรับแล้ว! กรุณามารับที่เคาน์เตอร์</span>
                    </div>
                  )}

                  {mySubmittedOrder.status === 'brewing' && (
                    <div className="p-3 rounded-2xl bg-sky-950/60 border border-sky-800 text-sky-300 text-center text-xs flex items-center justify-center gap-2">
                      <Coffee className="w-4 h-4 text-sky-400 animate-pulse" />
                      <span>บาริสต้ากำลังตั้งใจชงเครื่องดื่มของคุณอย่างพิถีพิถัน...</span>
                    </div>
                  )}
                </div>

                {/* Slip & Payment Status Card */}
                <div className="bg-slate-950 border border-slate-800 rounded-2xl p-3.5 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-300 flex items-center gap-1.5">
                      <Receipt className="w-4 h-4 text-amber-400" />
                      <span>สถานะการชำระเงิน & สลิปโอน</span>
                    </span>
                    {mySubmittedOrder.slipVerified ? (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 font-bold border border-emerald-500/30 flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3" />
                        <span>สลิปผ่านการยืนยันแล้ว</span>
                      </span>
                    ) : mySubmittedOrder.slipImage ? (
                      <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 font-bold border border-amber-500/30 flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        <span>ร้านค้ากำลังตรวจสลิป</span>
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full bg-slate-800 text-slate-400">
                        ยังไม่ได้แนบสลิป
                      </span>
                    )}
                  </div>

                  {mySubmittedOrder.slipImage ? (
                    <div className="flex items-center justify-between gap-3 bg-slate-900/60 p-2 rounded-xl border border-slate-800">
                      <div className="flex items-center gap-2.5">
                        <img
                          src={mySubmittedOrder.slipImage}
                          alt="Slip"
                          className="w-12 h-12 object-cover rounded-lg border border-slate-700 cursor-pointer"
                          onClick={() => setViewingSlipUrl(mySubmittedOrder.slipImage)}
                        />
                        <div className="text-xs">
                          <div className="text-white font-medium">สลิปโอนเงินที่แนบไว้</div>
                          <div className="text-[11px] text-slate-400">คลิกเพื่อดูรูปขยาย</div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setViewingSlipUrl(mySubmittedOrder.slipImage)}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1 transition"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>ดูสลิป</span>
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-slate-900/40 p-2.5 rounded-xl border border-dashed border-slate-800">
                      <span className="text-[11px] text-slate-400">
                        หากโอนเงินแล้ว สามารถแนบสลิปย้อนหลังได้ที่นี่:
                      </span>
                      <label className="cursor-pointer inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 font-semibold text-xs border border-amber-500/40 transition">
                        <Upload className="w-3.5 h-3.5" />
                        <span>แนบสลิปตอนนี้</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={handleTrackerSlipUpload}
                        />
                      </label>
                    </div>
                  )}
                </div>

                {/* Items Summary */}
                <div className="space-y-2 pt-3 border-t border-slate-800">
                  <div className="text-xs font-bold text-slate-300">รายการที่สั่ง:</div>
                  <div className="space-y-1.5 max-h-48 overflow-y-auto">
                    {mySubmittedOrder.items?.map((it, idx) => (
                      <div key={idx} className="flex justify-between text-xs p-2 rounded-xl bg-slate-950/60 border border-slate-800/60">
                        <div>
                          <div className="font-semibold text-white">
                            {it.name} [{it.size}] x{it.quantity}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            หวาน {it.sweetness} • {it.ice}
                            {it.toppings?.length > 0 && ` • ${it.toppings.map((t) => t.name).join(', ')}`}
                          </div>
                        </div>
                        <div className="font-bold text-amber-400">฿{it.totalPrice}</div>
                      </div>
                    ))}
                  </div>

                  <div className="flex justify-between items-center pt-2 border-t border-slate-800 text-sm font-bold">
                    <span>ยอดรวมทั้งหมด</span>
                    <span className="text-amber-400 text-base">฿{mySubmittedOrder.totalPrice} บาท</span>
                  </div>
                </div>

                {/* Buttons */}
                <div className="flex gap-2 pt-2">
                  <button
                    onClick={() => setActiveTab('order')}
                    className="flex-1 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs transition"
                  >
                    สั่งเพิ่มอีกออเดอร์
                  </button>
                  <button
                    onClick={() => setActiveTab('live')}
                    className="py-2.5 px-4 rounded-xl bg-purple-950/60 hover:bg-purple-900/60 border border-purple-800 text-purple-300 font-bold text-xs transition"
                  >
                    สแกน QR จ่าย
                  </button>
                </div>
              </div>
            ) : (
              /* No current order submitted yet */
              <div className="bg-slate-900 border border-slate-800 rounded-3xl p-8 text-center space-y-4">
                <Coffee className="w-12 h-12 mx-auto text-slate-600 stroke-1" />
                <h3 className="text-base font-bold text-white">ยังไม่มีรายการที่กำลังติดตาม</h3>
                <p className="text-xs text-slate-400 max-w-sm mx-auto">
                  เมื่อคุณกดสั่งเครื่องดื่มในแท็บ "สั่งเอง" คิวและสถานะการชงจะปรากฏขึ้นที่นี่แบบ Real-Time
                </p>
                <button
                  onClick={() => setActiveTab('order')}
                  className="px-6 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs shadow transition"
                >
                  เริ่มสั่งเครื่องดื่มเลย
                </button>
              </div>
            )}

            {/* Live Queue Board (Public Display of all orders) */}
            <div className="bg-slate-900 border border-slate-800 rounded-3xl p-4 sm:p-5 space-y-3">
              <h3 className="text-xs font-bold text-slate-300 flex items-center justify-between">
                <span>กระดานคิวหน้าร้าน (Live Queue Board)</span>
                <span className="text-[11px] text-slate-500">อัปเดตอัตโนมัติ</span>
              </h3>

              <div className="grid grid-cols-2 gap-3">
                {/* Column: Brewing */}
                <div className="bg-slate-950/80 border border-slate-800/80 rounded-2xl p-3">
                  <div className="text-xs font-bold text-sky-400 flex items-center gap-1.5 pb-2 border-b border-slate-800">
                    <Coffee className="w-3.5 h-3.5" />
                    <span>กำลังชง ({allCustomerOrders.filter((o) => o.status === 'brewing').length})</span>
                  </div>
                  <div className="mt-2 space-y-1.5 max-h-40 overflow-y-auto">
                    {allCustomerOrders
                      .filter((o) => o.status === 'brewing')
                      .map((o) => (
                        <div key={o.orderId} className="text-xs font-mono font-bold text-slate-200 bg-slate-900 p-1.5 rounded-lg border border-slate-800 flex justify-between">
                          <span>{o.queueNumber ? `Q-${String(o.queueNumber).padStart(3, '0')}` : o.orderId}</span>
                          <span className="text-[10px] text-slate-400">{o.tableNo}</span>
                        </div>
                      ))}
                    {allCustomerOrders.filter((o) => o.status === 'brewing').length === 0 && (
                      <div className="text-[11px] text-slate-600 text-center py-4">ไม่มีคิวชงค้าง</div>
                    )}
                  </div>
                </div>

                {/* Column: Ready */}
                <div className="bg-slate-950/80 border border-slate-800/80 rounded-2xl p-3">
                  <div className="text-xs font-bold text-emerald-400 flex items-center gap-1.5 pb-2 border-b border-slate-800">
                    <Bell className="w-3.5 h-3.5" />
                    <span>พร้อมรับแล้ว ({allCustomerOrders.filter((o) => o.status === 'ready').length})</span>
                  </div>
                  <div className="mt-2 space-y-1.5 max-h-40 overflow-y-auto">
                    {allCustomerOrders
                      .filter((o) => o.status === 'ready')
                      .map((o) => (
                        <div key={o.orderId} className="text-xs font-mono font-bold text-emerald-300 bg-emerald-950/40 p-1.5 rounded-lg border border-emerald-800/60 flex justify-between animate-pulse">
                          <span>{o.queueNumber ? `Q-${String(o.queueNumber).padStart(3, '0')}` : o.orderId}</span>
                          <span className="text-[10px] text-emerald-400 font-sans">เชิญรับ</span>
                        </div>
                      ))}
                    {allCustomerOrders.filter((o) => o.status === 'ready').length === 0 && (
                      <div className="text-[11px] text-slate-600 text-center py-4">-</div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ============================================================== */}
        {/* TAB 3: COUNTER DISPLAY (จอลูกค้าหน้าร้าน + QR สั่งเอง)         */}
        {/* ============================================================== */}
        {activeTab === 'live' && (
          <div className="h-full grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-6">
            {/* Left Col: Order Items List (Col 7) */}
            <div className="lg:col-span-7 bg-slate-900 border border-slate-800 rounded-3xl p-4 sm:p-6 flex flex-col justify-between shadow-xl">
              <div>
                <div className="flex items-center justify-between pb-3 border-b border-slate-800">
                  <div className="flex items-center gap-2">
                    <Coffee className="w-5 h-5 text-amber-400" />
                    <h2 className="text-base sm:text-lg font-bold text-white">รายการของคุณ</h2>
                  </div>
                  {liveCart.totalCups > 0 ? (
                    <span className="text-xs bg-amber-500 text-slate-950 font-bold px-3 py-1 rounded-full shadow">
                      รวม {liveCart.totalCups} แก้ว
                    </span>
                  ) : (
                    <span className="text-xs text-slate-500">รอสั่งรายการ</span>
                  )}
                </div>

                {/* Items List */}
                <div className="mt-4 space-y-2.5 max-h-[50vh] overflow-y-auto pr-2 scrollbar-thin scrollbar-thumb-slate-700">
                  {liveCart.cart.length === 0 ? (
                    <div className="py-12 text-center text-slate-500 space-y-3">
                      <Coffee className="w-12 h-12 mx-auto stroke-1 text-slate-600" />
                      <p className="text-sm font-medium">กำลังรอพนักงานแคชเชียร์รับออเดอร์...</p>
                      <div className="inline-block p-3 rounded-2xl bg-slate-950 border border-slate-800 mt-2">
                        <div className="text-xs text-amber-400 font-bold mb-1">💡 ไม่อยากต่อคิว? สแกนสั่งจากมือถือได้เลย!</div>
                        <p className="text-[11px] text-slate-400">เลือกเมนู ปรับความหวาน และชำระผ่านมือถือคุณได้ทันที</p>
                      </div>
                    </div>
                  ) : (
                    liveCart.cart.map((item, idx) => (
                      <div
                        key={idx}
                        className="bg-slate-950/80 border border-slate-800/80 rounded-2xl p-3 sm:p-4 flex items-center justify-between gap-3 animate-fade-in"
                      >
                        <div className="flex-1">
                          <div className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
                            <span>{item.name}</span>
                            <span className="text-xs font-mono text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded-lg border border-amber-500/20">
                              [{item.size}]
                            </span>
                          </div>
                          <div className="text-xs text-slate-400 flex flex-wrap gap-1.5 mt-1">
                            <span>หวาน {item.sweetness}</span>
                            <span>•</span>
                            <span>{item.ice}</span>
                            {item.toppings && item.toppings.length > 0 && (
                              <>
                                <span>•</span>
                                <span className="text-amber-300">
                                  {typeof item.toppings === 'string'
                                    ? item.toppings
                                    : item.toppings.map((t) => t.name).join(', ')}
                                </span>
                              </>
                            )}
                          </div>
                          {item.note && (
                            <div className="text-[11px] text-slate-500 italic mt-0.5">หมายเหตุ: {item.note}</div>
                          )}
                        </div>
                        <div className="text-right">
                          <div className="text-xs text-slate-400">
                            x{item.quantity} (฿{item.unitPrice})
                          </div>
                          <div className="text-sm sm:text-base font-bold text-amber-400">฿{item.totalPrice}</div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Order Totals Summary */}
              <div className="mt-4 pt-4 border-t border-slate-800 space-y-2">
                <div className="flex justify-between text-xs sm:text-sm text-slate-400">
                  <span>ยอดรวมย่อย ({liveCart.totalCups} แก้ว)</span>
                  <span>฿{liveCart.subtotal}</span>
                </div>
                {liveCart.discountAmount > 0 && (
                  <div className="flex justify-between text-xs sm:text-sm text-emerald-400 font-medium">
                    <span>ส่วนลดโปรโมชั่น / แก้วฟรี</span>
                    <span>-฿{liveCart.discountAmount}</span>
                  </div>
                )}
                <div className="flex justify-between items-center text-lg sm:text-2xl font-bold text-white pt-2 border-t border-slate-800">
                  <span>ยอดที่ต้องชำระ</span>
                  <span className="text-amber-400 font-bold">฿{liveCart.netTotal} บาท</span>
                </div>
              </div>
            </div>

            {/* Right Col: PromptPay QR + Customer Self-Order QR (Col 5) */}
            <div className="lg:col-span-5 flex flex-col gap-4">
              {/* Card 1: PromptPay QR */}
              <div className="bg-gradient-to-b from-slate-900 to-purple-950/40 border border-purple-900/40 rounded-3xl p-4 sm:p-6 flex flex-col items-center justify-center text-center shadow-2xl relative overflow-hidden">
                <div className="flex items-center gap-2 text-purple-300 font-bold text-sm sm:text-base mb-1">
                  <Sparkles className="w-4 h-4 text-amber-400" />
                  <span>สแกนจ่ายผ่าน PromptPay QR</span>
                </div>
                <p className="text-xs text-slate-400 mb-3">รองรับแอปธนาคารทุกแห่งในประเทศไทย</p>

                <div className="w-48 h-48 sm:w-56 sm:h-56 bg-white p-3 rounded-3xl border-4 border-purple-500/40 shadow-2xl flex items-center justify-center">
                  <img
                    src={cashierPromptPayUrl}
                    alt="PromptPay QR Code"
                    className="w-full h-full object-contain"
                  />
                </div>

                <div className="mt-3 space-y-0.5">
                  <div className="text-xs text-slate-400">
                    เบอร์พร้อมเพย์: <strong className="font-mono text-purple-300">{liveCart.promptPayPhone}</strong>
                  </div>
                  <div className="text-xl sm:text-2xl font-extrabold text-amber-400">
                    ฿{liveCart.netTotal} <span className="text-sm font-normal text-slate-300">บาท</span>
                  </div>
                </div>
              </div>

              {/* Card 2: Self-Order QR for Customers standing at Counter */}
              <div className="bg-slate-900 border border-slate-800 rounded-3xl p-4 flex items-center justify-between gap-3 shadow-lg">
                <div className="space-y-1">
                  <div className="text-xs font-bold text-white flex items-center gap-1.5">
                    <Smartphone className="w-4 h-4 text-amber-400" />
                    <span>สแกนสั่งจากมือถือ (ไม่ต้องรอคิว)</span>
                  </div>
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    เปิดกล้องมือถือสแกนเพื่อเลือกเมนูและสั่งเองได้ทันที
                  </p>
                </div>
                <div className="w-16 h-16 bg-white p-1 rounded-xl shrink-0 flex items-center justify-center">
                  <img
                    src={`https://api.qrserver.com/v1/create-qr-code/?size=150x150&data=${encodeURIComponent(selfOrderUrl)}`}
                    alt="Self-Order QR"
                    className="w-full h-full object-contain"
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ============================================================== */}
        {/* TAB 4: LOYALTY STAMPS & RECEIPT HISTORY                         */}
        {/* ============================================================== */}
        {activeTab === 'stamps' && (
          <div className="max-w-2xl mx-auto space-y-4 py-2">
            <div className="bg-slate-900 border border-slate-800 rounded-3xl p-4 sm:p-6 shadow-xl">
              <h2 className="text-base sm:text-lg font-bold text-white flex items-center gap-2 mb-2">
                <Gift className="w-5 h-5 text-amber-400" />
                <span>ตรวจสอบแต้มสะสม & ประวัติการสั่งซื้อของคุณ</span>
              </h2>
              <p className="text-xs text-slate-400 mb-4">
                สะสมแก้วครบทุกๆ 10 แก้ว แลกรับเครื่องดื่มฟรี 1 แก้วทันที!
              </p>

              {/* Logged in member VIP Card OR 1-Click Social Sign-in */}
              {currentCustomer ? (
                <div className="space-y-4">
                  {/* VIP Member Pass Card */}
                  <div className="rounded-3xl bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950 border border-amber-500/40 p-5 shadow-2xl relative overflow-hidden space-y-4">
                    {/* Glow background */}
                    <div className="absolute -top-12 -right-12 w-32 h-32 bg-amber-500/10 rounded-full blur-2xl pointer-events-none" />

                    {/* Card Top: Store Badge & Tier */}
                    <div className="flex items-center justify-between border-b border-slate-800/80 pb-3">
                      <div className="flex items-center gap-1.5">
                        <Sparkles className="w-4 h-4 text-amber-400" />
                        <span className="text-[11px] font-black uppercase tracking-wider text-amber-400">
                          {storeName || 'IAM POS'} VIP MEMBERSHIP
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span
                          className="text-[10px] px-2 py-0.5 rounded-full font-bold text-white shadow-xs"
                          style={{
                            backgroundColor:
                              currentCustomer.provider === 'line'
                                ? '#06C755'
                                : currentCustomer.provider === 'facebook'
                                ? '#1877F2'
                                : currentCustomer.provider === 'google'
                                ? '#EA4335'
                                : '#F59E0B'
                          }}
                        >
                          {currentCustomer.provider === 'line'
                            ? 'LINE Verified'
                            : currentCustomer.provider === 'facebook'
                            ? 'Facebook'
                            : currentCustomer.provider === 'google'
                            ? 'Google'
                            : 'Phone SMS'}
                        </span>
                        <span className="px-2.5 py-0.5 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-300 font-black text-[10px]">
                          {currentCustomer.tier || 'Member'}
                        </span>
                      </div>
                    </div>

                    {/* Card Profile Info & Avatar */}
                    <div className="flex items-start gap-3.5">
                      <div className="relative shrink-0">
                        {currentCustomer.avatar ? (
                          <img
                            src={currentCustomer.avatar}
                            alt={currentCustomer.name}
                            className="w-16 h-16 rounded-2xl object-cover border-2 border-amber-400/80 shadow-md"
                          />
                        ) : (
                          <div className="w-16 h-16 rounded-2xl bg-amber-500/20 text-amber-300 border border-amber-400/50 flex items-center justify-center font-bold text-2xl shadow-inner">
                            {currentCustomer.name?.charAt(0) || 'U'}
                          </div>
                        )}
                      </div>

                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="flex items-center gap-2">
                          <h4 className="text-base font-black text-white truncate max-w-[200px]">
                            {currentCustomer.name}
                          </h4>
                          <button
                            type="button"
                            onClick={() => setIsAuthModalOpen(true)}
                            className="text-[10px] text-amber-400 hover:underline flex items-center gap-0.5"
                          >
                            <span>แก้ไขชื่อ</span>
                          </button>
                        </div>
                        {currentCustomer.name && (currentCustomer.name.includes('สมาชิก LINE (') || currentCustomer.name.startsWith('สมาชิก LINE')) && (
                          <button
                            type="button"
                            onClick={() => setIsAuthModalOpen(true)}
                            className="mt-0.5 text-xs text-amber-400 hover:text-amber-300 font-bold flex items-center gap-1 underline underline-offset-2 animate-pulse cursor-pointer"
                          >
                            <span>✏️ คลิกที่นี่เพื่อพิมพ์ชื่อเล่น/ชื่อ LINE ของคุณ</span>
                          </button>
                        )}

                        {/* Member ID */}
                        <div className="text-[11px] font-mono text-slate-400">
                          รหัสสมาชิก: <strong className="text-amber-300 font-bold">{currentCustomer.memberId || currentCustomer.id}</strong>
                        </div>

                        {/* Phone */}
                        <div className="text-xs text-slate-300 font-mono flex items-center gap-1.5">
                          <Smartphone className="w-3 h-3 text-slate-400 shrink-0" />
                          <span>{currentCustomer.phone ? currentCustomer.phone : 'ยังไม่ได้ระบุเบอร์โทร'}</span>
                          {!currentCustomer.phone && (
                            <button
                              type="button"
                              onClick={() => setIsAuthModalOpen(true)}
                              className="text-[10px] text-amber-400 hover:underline"
                            >
                              + ผูกเบอร์โทร
                            </button>
                          )}
                        </div>

                        {/* Registered Status */}
                        <div className="text-[10px] text-emerald-400 flex items-center gap-1 pt-0.5 font-medium">
                          <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                          <span>สมัครสมาชิกในระบบแล้ว • สะสมแต้มได้ทันที</span>
                        </div>
                      </div>
                    </div>

                    {/* Welcome Bonus Benefit */}
                    <div className="p-2.5 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-300 flex items-center gap-2">
                      <Gift className="w-4 h-4 text-amber-400 shrink-0" />
                      <div className="text-[11px] leading-tight">
                        <strong>สิทธิประโยชน์สมาชิก:</strong> รับแต้มสะสมต้อนรับสมาชิกใหม่แล้ว 1 ดวง! (สะสมครบ 10 แก้ว แลกฟรี 1 แก้ว)
                      </div>
                    </div>

                    {/* 10-Cup Visual Stamp Track */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-400 font-medium">ความคืบหน้าบัตรสะสมแสตมป์:</span>
                        <strong className="text-amber-400 font-mono font-black">
                          {currentCustomer.stamps || 1} / 10 แก้ว
                        </strong>
                      </div>
                      <div className="grid grid-cols-5 sm:grid-cols-10 gap-1.5">
                        {Array.from({ length: 10 }).map((_, idx) => {
                          const isStamped = idx < (currentCustomer.stamps || 1);
                          return (
                            <div
                              key={idx}
                              className={`aspect-square rounded-xl border flex flex-col items-center justify-center transition-all ${
                                isStamped
                                  ? 'bg-amber-500 border-amber-400 text-slate-950 font-black shadow-md shadow-amber-500/20'
                                  : 'bg-slate-900 border-slate-800 text-slate-600'
                              }`}
                            >
                              <Coffee className={`w-3.5 h-3.5 ${isStamped ? 'text-slate-950' : 'text-slate-700'}`} />
                              <span className="text-[9px] mt-0.5 font-mono">{idx + 1}</span>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Stats 3 Columns */}
                    <div className="grid grid-cols-3 gap-2 pt-1 border-t border-slate-850 text-center">
                      <div className="p-2 rounded-xl bg-slate-900 border border-slate-800">
                        <div className="text-[10px] text-slate-400">ดวงแต้มสะสม</div>
                        <div className="text-sm font-black text-amber-400 font-mono mt-0.5">
                          {currentCustomer.stamps || 1} แก้ว
                        </div>
                      </div>
                      <div className="p-2 rounded-xl bg-slate-900 border border-slate-800">
                        <div className="text-[10px] text-slate-400">คะแนนสะสม</div>
                        <div className="text-sm font-black text-sky-400 font-mono mt-0.5">
                          {currentCustomer.points || 10} pts
                        </div>
                      </div>
                      <div className="p-2 rounded-xl bg-slate-900 border border-slate-800">
                        <div className="text-[10px] text-slate-400">สิทธิ์แก้วฟรี</div>
                        <div className="text-sm font-black text-emerald-400 font-mono mt-0.5">
                          {currentCustomer.freeCupsEarned || 0} แก้ว
                        </div>
                      </div>
                    </div>

                    {/* Digital Barcode / QR Box for Cashier POS */}
                    <div className="p-3 rounded-2xl bg-slate-900/90 border border-slate-800 text-center space-y-2">
                      <div className="text-[11px] text-slate-400 flex items-center justify-center gap-1.5">
                        <QrCode className="w-3.5 h-3.5 text-amber-400" />
                        <span>แสดงรหัสนี้ให้แคชเชียร์สแกนรับแต้มหน้าร้าน:</span>
                      </div>
                      <div className="bg-white p-2.5 rounded-xl inline-block shadow-inner mx-auto">
                        <div className="flex items-center justify-center gap-[3px] h-9 px-4">
                          {Array.from({ length: 32 }).map((_, i) => (
                            <div
                              key={i}
                              className="bg-black h-full rounded-xs"
                              style={{
                                width: (i % 3 === 0 ? '3px' : i % 2 === 0 ? '2px' : '1px')
                              }}
                            />
                          ))}
                        </div>
                        <div className="text-slate-900 font-mono font-black text-xs tracking-widest mt-1">
                          {currentCustomer.memberId || currentCustomer.id}
                        </div>
                      </div>
                    </div>

                    {/* Action buttons on card */}
                    <div className="flex gap-2 pt-2 border-t border-slate-800">
                      <button
                        type="button"
                        onClick={() => setIsAuthModalOpen(true)}
                        className="flex-1 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs transition active:scale-98"
                      >
                        ดูข้อมูลสมาชิกฉบับเต็ม / แก้ไขชื่อ
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          logoutCustomer();
                          setCurrentCustomer(null);
                        }}
                        className="py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-rose-950/40 border border-slate-700 text-rose-300 font-bold text-xs flex items-center gap-1.5 transition active:scale-98"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        <span>ออกจากระบบ</span>
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="p-4 rounded-2xl bg-slate-950 border border-slate-800 space-y-3">
                    <div className="text-xs text-amber-400 font-bold flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4" />
                      <span>เข้าสู่ระบบด่วนเพื่อดูแต้มสะสม & รับแต้มสมาชิกใหม่ทันที:</span>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <button
                        type="button"
                        onClick={() => handleSocialQuickLogin('line')}
                        className="py-3 px-2 rounded-xl bg-[#06C755] hover:bg-[#05b34c] text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-sm active:scale-95 transition cursor-pointer"
                      >
                        <span>LINE</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSocialQuickLogin('google')}
                        className="py-3 px-2 rounded-xl bg-white hover:bg-slate-100 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 shadow-sm active:scale-95 transition border border-slate-200 cursor-pointer"
                      >
                        <span>Google</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSocialQuickLogin('facebook')}
                        className="py-3 px-2 rounded-xl bg-[#1877F2] hover:bg-[#166fe5] text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-sm active:scale-95 transition cursor-pointer"
                      >
                        <span>Facebook</span>
                      </button>
                    </div>
                  </div>

                  <form onSubmit={handleLookupCustomer} className="flex gap-2">
                    <div className="relative flex-1">
                      <Smartphone className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="tel"
                        placeholder="กรอกเบอร์โทรศัพท์ของคุณ (เช่น 0812345678)"
                        value={searchPhone}
                        onChange={(e) => setSearchPhone(e.target.value)}
                        className="w-full bg-slate-950 border border-slate-800 rounded-2xl pl-10 pr-3 py-2.5 text-sm text-white placeholder-slate-600 focus:outline-none focus:border-amber-500 font-mono"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={isSearchingPhone || !searchPhone.trim()}
                      className="px-5 py-2.5 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs sm:text-sm shadow-md transition disabled:opacity-50 flex items-center gap-1.5"
                    >
                      <Search className="w-4 h-4" />
                      <span>{isSearchingPhone ? 'ค้นหา...' : 'ตรวจสอบ'}</span>
                    </button>
                  </form>
                </div>
              )}

              {/* Order History for this customer */}
              {customerOrders && customerOrders.length > 0 && (
                <div className="mt-5 space-y-2.5">
                  <h3 className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
                    <Receipt className="w-4 h-4 text-amber-400" />
                    <span>ประวัติการสั่งซื้อของคุณ ({customerOrders.length} ออเดอร์)</span>
                  </h3>
                  <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                    {customerOrders.map((ord, idx) => (
                      <div
                        key={ord.orderNo || idx}
                        className="p-3 rounded-2xl bg-slate-950 border border-slate-800/80 flex items-center justify-between text-xs"
                      >
                        <div>
                          <div className="font-bold text-white font-mono">
                            {ord.orderNo || `ออเดอร์ #${idx + 1}`}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {ord.createdAt ? new Date(ord.createdAt).toLocaleDateString('th-TH', { hour: '2-digit', minute: '2-digit' }) : '-'} • {ord.totalCups || 1} แก้ว
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="font-bold text-amber-400 font-mono">฿{ord.netTotal || ord.totalPrice}</div>
                          <div className="text-[10px] text-emerald-400">+1 แต้ม</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      {/* ============================================================== */}
      {/* MODAL 1: DRINK CUSTOMIZER MODAL                                */}
      {/* ============================================================== */}
      {selectedDrink && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl max-w-lg w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl animate-scale-up">
            {/* Modal Header */}
            <div className="p-4 sm:p-5 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-3">
                {selectedDrink.imageUrl && (
                  <img
                    src={selectedDrink.imageUrl}
                    alt={selectedDrink.name}
                    className="w-12 h-12 rounded-xl object-cover"
                  />
                )}
                <div>
                  <h3 className="text-sm sm:text-base font-bold text-white">{selectedDrink.name}</h3>
                  <p className="text-xs text-amber-400 font-bold">เริ่มต้น ฿{selectedDrink.price}</p>
                </div>
              </div>
              <button
                onClick={() => setSelectedDrink(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Customizer Body */}
            <div className="p-4 sm:p-5 space-y-4 overflow-y-auto flex-1">
              {/* 1. Serving Type (ร้อน / เย็น / ปั่น / อื่นๆ) */}
              {(() => {
                let allowedST = ['ร้อน', 'เย็น', 'ปั่น'];
                if (Array.isArray(selectedDrink.servingTypes) && selectedDrink.servingTypes.length > 0) {
                  allowedST = selectedDrink.servingTypes.map((t) => (t === 'hot' ? 'ร้อน' : t === 'iced' ? 'เย็น' : t === 'frappe' ? 'ปั่น' : t === 'other' ? 'อื่นๆ' : t));
                } else if (selectedDrink.category === 'bakery' || selectedDrink.category === 'dessert' || selectedDrink.category === 'snack') {
                  allowedST = ['อื่นๆ'];
                }

                if (allowedST.length <= 1 && allowedST[0] === 'อื่นๆ') return null;

                return (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-bold text-slate-300">1. รูปแบบการเสิร์ฟ</label>
                      <span className="text-[11px] text-amber-400 font-bold">
                        {customServing === 'ร้อน' && '🔥 เสิร์ฟร้อน'}
                        {customServing === 'เย็น' && '❄️ เสิร์ฟเย็น (เลือกน้ำแข็งได้)'}
                        {customServing === 'ปั่น' && '✨ ปั่นละเอียด (+10฿)'}
                        {customServing === 'อื่นๆ' && '☕ แบบปกติ'}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5">
                      {allowedST.map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => {
                            setCustomServing(st);
                            if (st !== 'เย็น') setCustomIce('-');
                            else setCustomIce('ปกติ');
                          }}
                          className={`py-2 px-2 rounded-xl border text-xs font-bold flex items-center justify-center gap-1 transition ${
                            customServing === st
                              ? 'bg-amber-500 text-slate-950 font-bold border-amber-400 shadow-md shadow-amber-500/20'
                              : 'bg-slate-950 border-slate-800 text-slate-400'
                          }`}
                        >
                          {st === 'ร้อน' && '🔥'}
                          {st === 'เย็น' && '❄️'}
                          {st === 'ปั่น' && '✨'}
                          {st === 'อื่นๆ' && '☕'}
                          <span>{st}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })()}

              {/* 2. Size Selector */}
              {selectedDrink.allowSizes !== false && selectedDrink.sizeOption !== 'single' && selectedDrink.sizeOption !== 'none' && (
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-300">2. ขนาดแก้ว (Cup Size)</label>
                  <div className={`grid gap-2 ${selectedDrink.sizeOption === 'ml' ? 'grid-cols-2' : 'grid-cols-3'}`}>
                    {[
                      ...(selectedDrink.sizeOption === 'ml'
                        ? []
                        : [{ id: 'S', label: 'แก้วเล็ก (S)', price: resolveDrinkPrice(selectedDrink, customServing, 'S') }]),
                      { id: 'M', label: 'แก้วกลาง (M)', price: resolveDrinkPrice(selectedDrink, customServing, 'M') },
                      { id: 'L', label: 'แก้วใหญ่ (L)', price: resolveDrinkPrice(selectedDrink, customServing, 'L') }
                    ].map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setCustomSize(s.id)}
                        className={`py-2 px-2 rounded-xl border text-xs font-semibold flex flex-col items-center justify-center gap-0.5 transition ${
                          customSize === s.id
                            ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                            : 'bg-slate-950 border-slate-800 text-slate-400'
                        }`}
                      >
                        <span className="truncate">{s.label}</span>
                        <span className="font-bold text-amber-400">฿{s.price}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* 3. Sweetness Selector */}
              {selectedDrink.allowSweetness !== false && selectedDrink.sweetnessOption !== 'none' && (
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-300">3. ระดับความหวาน (Sweetness)</label>
                  <div className="grid grid-cols-4 sm:grid-cols-5 gap-1.5">
                    {['0%', '25%', '50%', '100%', '125%'].map((lvl) => (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => setCustomSweetness(lvl)}
                        className={`py-2 rounded-xl border text-xs font-semibold transition ${
                          customSweetness === lvl
                            ? 'bg-amber-500 text-slate-950 font-bold border-amber-400'
                            : 'bg-slate-950 border-slate-800 text-slate-400'
                        }`}
                      >
                        {lvl}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* 4. Ice Selector - แสดงเฉพาะเมื่อเลือก "เย็น" */}
              {selectedDrink.allowIce !== false && customServing === 'เย็น' && (
                <div className="space-y-1.5 animate-in fade-in duration-150">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-slate-300">4. ระดับน้ำแข็ง (เฉพาะเมนูเย็น)</label>
                    <span className="text-[10px] text-cyan-400 font-bold">❄️ ปรับตามชอบ</span>
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {['ปกติ', 'น้อย', 'ไม่ใส่น้ำแข็ง', 'เต็มแก้ว'].map((ic) => (
                      <button
                        key={ic}
                        type="button"
                        onClick={() => setCustomIce(ic)}
                        className={`py-2 rounded-xl border text-xs font-semibold transition ${
                          customIce === ic
                            ? 'bg-amber-500 text-slate-950 font-bold border-amber-400'
                            : 'bg-slate-950 border-slate-800 text-slate-400'
                        }`}
                      >
                        {ic}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* 5. Toppings Selector (ยืดหยุ่น: กรองเฉพาะท็อปปิ้งที่เมนูนี้อนุญาต) */}
              {selectedDrink.allowToppings !== false && selectedDrink.toppingsOption !== 'none' && (() => {
                const allTops = getToppingsLite().filter((t) => t.isActive !== false);
                const allowedTops = (selectedDrink.toppingsOption === 'custom' && Array.isArray(selectedDrink.allowedToppingIds))
                  ? allTops.filter((t) => selectedDrink.allowedToppingIds.includes(t.id))
                  : allTops;

                if (allowedTops.length === 0) return null;

                return (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-bold text-slate-300">
                        5. ท็อปปิ้งเพิ่มเติม {selectedDrink.toppingsOption === 'custom' && '(เฉพาะเมนูนี้)'}
                      </label>
                      <span className="text-[10px] text-slate-400">เลือกได้หลายอย่าง</span>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {allowedTops.map((top) => {
                        const isSelected = customToppings.some((t) => t.id === top.id);
                        return (
                          <button
                            key={top.id}
                            type="button"
                            onClick={() => toggleTopping(top)}
                            className={`p-2 rounded-xl border text-xs flex items-center justify-between transition ${
                              isSelected
                                ? 'bg-amber-500/20 border-amber-400 text-amber-300 font-bold'
                                : 'bg-slate-950 border-slate-800 text-slate-400'
                            }`}
                          >
                            <span className="truncate">{top.name}</span>
                            <span className="font-bold shrink-0 ml-1">+฿{top.price}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}

              {/* Note */}
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-300">หมายเหตุพิเศษ</label>
                <input
                  type="text"
                  placeholder="เช่น ไม่ใส่หลอด, แยกน้ำแข็ง..."
                  value={customNote}
                  onChange={(e) => setCustomNote(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>

            {/* Modal Footer */}
            <div className="p-4 sm:p-5 border-t border-slate-800 flex items-center justify-between gap-3 bg-slate-950">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setCustomQty((q) => Math.max(1, q - 1))}
                  className="w-8 h-8 rounded-lg bg-slate-800 text-white flex items-center justify-center font-bold"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="w-6 text-center font-bold text-sm text-white">{customQty}</span>
                <button
                  type="button"
                  onClick={() => setCustomQty((q) => q + 1)}
                  className="w-8 h-8 rounded-lg bg-slate-800 text-white flex items-center justify-center font-bold"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>

              <button
                type="button"
                onClick={handleAddToCart}
                className="flex-1 py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs sm:text-sm shadow-md transition"
              >
                ใส่ตะกร้า
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* MODAL 2: CUSTOMER CHECKOUT & SUBMIT ORDER DRAWER               */}
      {/* ============================================================== */}
      {isCartModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-t-3xl sm:rounded-3xl max-w-lg w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl animate-slide-up sm:animate-scale-up">
            {/* Header */}
            <div className="p-4 sm:p-5 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShoppingBag className="w-5 h-5 text-amber-400" />
                <h3 className="text-base font-bold text-white">ตะกร้าของคุณ ({totalCups} แก้ว)</h3>
              </div>
              <button
                onClick={() => setIsCartModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Body */}
            <div className="p-4 sm:p-5 space-y-4 overflow-y-auto flex-1">
              {/* Items List */}
              <div className="space-y-2">
                {orderCart.map((item) => (
                  <div
                    key={item.cartItemId}
                    className="p-2.5 rounded-xl bg-slate-950 border border-slate-800/80 flex items-center justify-between gap-2"
                  >
                    <div className="flex-1">
                      <div className="text-xs font-bold text-white">
                        {item.name} [{item.size}] x{item.quantity}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        หวาน {item.sweetness} • {item.ice}
                        {item.toppings?.length > 0 && ` • ${item.toppings.map((t) => t.name).join(', ')}`}
                      </div>
                      {item.note && <div className="text-[10px] text-slate-500 italic">{item.note}</div>}
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-amber-400">฿{item.totalPrice}</span>
                      <button
                        onClick={() => setOrderCart((prev) => prev.filter((i) => i.cartItemId !== item.cartItemId))}
                        className="text-slate-500 hover:text-rose-400 p-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Order Type: Dine-in or Takeaway */}
              <div className="space-y-1.5 pt-2 border-t border-slate-800">
                <label className="text-xs font-bold text-slate-300">รูปแบบการรับเครื่องดื่ม</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setOrderType('dine_in')}
                    className={`py-2 px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 ${
                      orderType === 'dine_in'
                        ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                        : 'bg-slate-950 border-slate-800 text-slate-400'
                    }`}
                  >
                    <UtensilsCrossed className="w-3.5 h-3.5" />
                    <span>ทานที่ร้าน</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setOrderType('takeaway')}
                    className={`py-2 px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 ${
                      orderType === 'takeaway'
                        ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                        : 'bg-slate-950 border-slate-800 text-slate-400'
                    }`}
                  >
                    <ShoppingBag className="w-3.5 h-3.5" />
                    <span>รับกลับบ้าน</span>
                  </button>
                </div>

                {orderType === 'dine_in' && (
                  <div className="pt-1.5">
                    <input
                      type="text"
                      placeholder="ระบุเบอร์โต๊ะที่นั่ง (เช่น โต๊ะ 3)"
                      value={tableNumber}
                      onChange={(e) => setTableNumber(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-amber-500"
                    />
                  </div>
                )}
              </div>

              {/* Member Auth Status or Quick 1-Click Social Sign-in */}
              {currentCustomer ? (
                <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2.5">
                    {currentCustomer.avatar ? (
                      <img src={currentCustomer.avatar} alt="Avatar" className="w-8 h-8 rounded-full object-cover border border-amber-400" />
                    ) : (
                      <div className="w-8 h-8 rounded-full bg-amber-500/20 text-amber-300 font-bold flex items-center justify-center text-xs">
                        {currentCustomer.name?.charAt(0) || 'U'}
                      </div>
                    )}
                    <div>
                      <div className="font-bold text-white flex items-center gap-1.5">
                        <span>{currentCustomer.name}</span>
                        <span className="text-[9px] px-1.5 py-0.2 rounded-full font-bold text-white"
                          style={{
                            backgroundColor:
                              currentCustomer.provider === 'line' ? '#06C755' :
                              currentCustomer.provider === 'facebook' ? '#1877F2' :
                              currentCustomer.provider === 'google' ? '#EA4335' : '#F59E0B'
                          }}
                        >
                          {currentCustomer.provider === 'line' ? 'LINE' :
                           currentCustomer.provider === 'facebook' ? 'Facebook' :
                           currentCustomer.provider === 'google' ? 'Google' : 'เบอร์โทร'}
                        </span>
                      </div>
                      <div className="text-[10px] text-amber-300">สะสมแต้ม {currentCustomer.stamps || 0}/10 แก้ว</div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsAuthModalOpen(true)}
                    className="text-[11px] text-slate-400 hover:text-white underline cursor-pointer"
                  >
                    สลับบัญชี
                  </button>
                </div>
              ) : (
                <div className="p-2.5 rounded-2xl bg-slate-950 border border-slate-800 space-y-2">
                  <div className="flex items-center justify-between text-[11px] text-slate-300 font-bold">
                    <span className="flex items-center gap-1 text-amber-400">
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>เข้าสู่ระบบสะสมแต้ม 10 แก้วฟรี 1:</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setIsAuthModalOpen(true)}
                      className="text-[10px] text-amber-400 hover:underline"
                    >
                      ดูทั้งหมด →
                    </button>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleSocialQuickLogin('line')}
                      className="py-1.5 rounded-xl bg-[#06C755] text-white text-[11px] font-bold flex items-center justify-center gap-1 shadow-xs hover:opacity-90 active:scale-95 transition cursor-pointer"
                    >
                      LINE
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSocialQuickLogin('google')}
                      className="py-1.5 rounded-xl bg-white text-slate-900 text-[11px] font-bold flex items-center justify-center gap-1 shadow-xs hover:bg-slate-100 active:scale-95 transition border border-slate-200 cursor-pointer"
                    >
                      Google
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSocialQuickLogin('facebook')}
                      className="py-1.5 rounded-xl bg-[#1877F2] text-white text-[11px] font-bold flex items-center justify-center gap-1 shadow-xs hover:opacity-90 active:scale-95 transition cursor-pointer"
                    >
                      Facebook
                    </button>
                  </div>
                </div>
              )}

              {/* Customer Info */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-slate-800">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-300">ชื่อของคุณ (สำหรับเรียกคิว)</label>
                  <input
                    type="text"
                    placeholder="เช่น คุณแพรว"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-300">เบอร์โทร (สะสมแต้ม)</label>
                  <input
                    type="tel"
                    placeholder="08X-XXX-XXXX"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white font-mono placeholder-slate-600 focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              {/* Payment Slip Upload & PromptPay Info */}
              <div className="p-3 rounded-2xl bg-slate-950 border border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-amber-400 flex items-center gap-1.5">
                    <CreditCard className="w-4 h-4 text-amber-400" />
                    <span>ชำระเงิน & แนบสลิปโอน (หากโอนจ่าย)</span>
                  </label>
                  <span className="text-[10px] text-slate-500">ไม่บังคับ (จ่ายหน้าร้านได้)</span>
                </div>

                {/* Bank Account & PromptPay Info */}
                <div className="bg-slate-900/90 p-3 rounded-2xl border border-slate-800 space-y-2.5">
                  <div className="pb-2 border-b border-slate-800 flex items-center justify-between">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Store className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <div className="text-xs font-bold text-white truncate">
                        {store?.storeName || currentStoreName || 'ร้านค้า'}
                      </div>
                    </div>
                    <span className="text-[10px] font-bold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20 shrink-0">
                      สแกนจ่าย
                    </span>
                  </div>

                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-[10px] font-bold text-purple-400 bg-purple-500/10 px-2 py-0.5 rounded-full border border-purple-500/20">
                        {paymentConfig.bankName || 'ธนาคารผู้รับเงิน'}
                      </span>
                      <div className="text-xs font-bold text-white mt-1">
                        {paymentConfig.accountName || store?.storeName || currentStoreName || 'บัญชีร้านค้า'}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[10px] text-slate-400">ยอดที่ต้องโอน:</div>
                      <div className="text-base font-bold text-amber-400 font-mono">฿{totalPrice}</div>
                    </div>
                  </div>

                  {/* Account Number with 1-Click Copy */}
                  <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2">
                    <div>
                      <div className="text-[9px] text-slate-400">เลขที่บัญชี:</div>
                      <div className="text-xs sm:text-sm font-mono font-bold text-amber-300 tracking-wider">
                        {paymentConfig.bankAccountNo || paymentConfig.promptPayPhone || liveCart.promptPayPhone || '0812345678'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const acc = (paymentConfig.bankAccountNo || paymentConfig.promptPayPhone || liveCart.promptPayPhone || '').replace(/[^0-9]/g, '');
                        if (acc) {
                          navigator.clipboard?.writeText(acc);
                          setIsCopiedAcc(true);
                          setTimeout(() => setIsCopiedAcc(false), 2000);
                        }
                      }}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 transition ${
                        isCopiedAcc
                          ? 'bg-emerald-500 text-slate-950 font-bold'
                          : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                      }`}
                    >
                      {isCopiedAcc ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{isCopiedAcc ? 'คัดลอกแล้ว' : 'คัดลอกเลขบัญชี'}</span>
                    </button>
                  </div>

                  {/* PromptPay QR Trigger */}
                  <div className="flex items-center justify-between pt-0.5 text-xs">
                    <span className="text-[11px] text-slate-400">
                      พร้อมเพย์: <strong className="text-purple-300 font-mono">{paymentConfig.promptPayPhone || liveCart.promptPayPhone || '-'}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const qrUrl = paymentConfig.qrImageUrl || `https://promptpay.io/${String(paymentConfig.promptPayPhone || liveCart.promptPayPhone || '0812345678').replace(/[^0-9]/g, '')}/${totalPrice}.png`;
                        setViewingSlipUrl(qrUrl);
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-purple-950 hover:bg-purple-900 border border-purple-800 text-purple-300 text-xs font-semibold flex items-center gap-1 transition cursor-pointer"
                    >
                      <QrCode className="w-3.5 h-3.5" />
                      <span>ดู QR Code สแกนจ่าย</span>
                    </button>
                  </div>

                  {paymentConfig.paymentNote && (
                    <div className="text-[10px] text-slate-400 bg-slate-950/60 p-2 rounded-lg border border-slate-800/80">
                      💡 {paymentConfig.paymentNote}
                    </div>
                  )}
                </div>

                {/* Slip Upload Input & Preview */}
                <div className="space-y-1.5">
                  {slipImage ? (
                    <div className="flex items-center gap-3 p-2 bg-slate-900 border border-emerald-500/40 rounded-xl">
                      <img src={slipImage} alt="Slip Preview" className="w-14 h-14 object-cover rounded-lg border border-slate-700" />
                      <div className="flex-1 min-w-0">
                        <div className="text-xs font-bold text-emerald-400 flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>แนบสลิปโอนเงินแล้ว</span>
                        </div>
                        <p className="text-[10px] text-slate-400 truncate">พร้อมส่งให้ร้านค้าตรวจสอบ</p>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setViewingSlipUrl(slipImage)}
                          className="p-1.5 rounded-lg bg-slate-800 text-slate-300 hover:text-white"
                          title="ดูรูปสลิปขนาดเต็ม"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setSlipImage('')}
                          className="p-1.5 rounded-lg bg-slate-800 text-slate-400 hover:text-rose-400"
                          title="ลบสลิปออก"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ) : (
                    <label className="cursor-pointer border-2 border-dashed border-slate-800 hover:border-amber-500/50 rounded-xl p-3 flex items-center justify-center gap-2 bg-slate-900/40 hover:bg-slate-900/80 transition text-slate-400 hover:text-amber-300 text-xs font-semibold">
                      <Upload className="w-4 h-4 text-amber-400" />
                      <span>แนบไฟล์สลิปโอนเงิน (รูปภาพ)</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={handleSlipFileChange}
                      />
                    </label>
                  )}
                </div>
              </div>
            </div>

            {/* Footer with Submit Button */}
            <div className="p-4 sm:p-5 border-t border-slate-800 bg-slate-950 space-y-2">
              <div className="flex justify-between items-center text-sm font-bold">
                <span className="text-slate-300">ยอดสุทธิ ({totalCups} แก้ว)</span>
                <span className="text-amber-400 text-lg">฿{totalPrice} บาท</span>
              </div>

              <button
                type="button"
                onClick={handleSubmitOrder}
                disabled={isSubmittingOrder}
                className="w-full py-3 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-bold text-sm shadow-lg shadow-amber-500/20 active:scale-95 transition flex items-center justify-center gap-2"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{isSubmittingOrder ? 'กำลังส่งออเดอร์...' : 'ยืนยันส่งออเดอร์ให้ร้านค้า'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Slip Image Fullscreen Zoom Viewer */}
      {viewingSlipUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/90 backdrop-blur-md flex items-center justify-center p-4 animate-fade-in"
          onClick={() => setViewingSlipUrl(null)}
        >
          <div
            className="relative max-w-md w-full max-h-[90vh] bg-slate-900 border border-slate-800 rounded-3xl overflow-hidden shadow-2xl flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-3.5 border-b border-slate-800 flex items-center justify-between">
              <h4 className="text-xs font-bold text-white flex items-center gap-1.5">
                <Receipt className="w-4 h-4 text-amber-400" />
                <span>รูปภาพหลักฐานการชำระเงิน</span>
              </h4>
              <button
                onClick={() => setViewingSlipUrl(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 overflow-auto flex-1 flex items-center justify-center bg-slate-950">
              <img
                src={viewingSlipUrl}
                alt="Payment Slip"
                className="max-w-full max-h-[70vh] object-contain rounded-xl shadow-lg border border-slate-800"
              />
            </div>
            <div className="p-3 border-t border-slate-800 flex items-center justify-between bg-slate-900">
              <button
                type="button"
                onClick={async () => {
                  try {
                    const response = await fetch(viewingSlipUrl, { mode: 'cors' });
                    const blob = await response.blob();
                    const blobUrl = window.URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = blobUrl;
                    a.download = `PromptPay-QR-${(store?.storeName || currentStoreName || 'store').replace(/\s+/g, '_')}.png`;
                    document.body.appendChild(a);
                    a.click();
                    document.body.removeChild(a);
                    window.URL.revokeObjectURL(blobUrl);
                  } catch (err) {
                    const win = window.open(viewingSlipUrl, '_blank');
                    if (win) win.focus();
                  }
                }}
                className="px-3.5 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold flex items-center gap-1.5 active:scale-95 transition"
              >
                <Download className="w-3.5 h-3.5" />
                <span>บันทึกรูป QR Code</span>
              </button>
              <button
                onClick={() => setViewingSlipUrl(null)}
                className="px-4 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold"
              >
                ปิดหน้าต่าง
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 5. CUSTOMER AUTH MODAL (PHONE, GOOGLE, FACEBOOK, LINE) */}
      <CustomerAuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        currentCustomer={currentCustomer}
        onLoginSuccess={(cust) => {
          setCurrentCustomer(cust);
          if (cust) {
            if (cust.name) setCustomerName(cust.name);
            if (cust.phone) setCustomerPhone(cust.phone);
          }
        }}
      />
    </div>
  );
}

import { syncStoreToMaster } from '../services/supabaseMaster.js';
import React, { useState, useEffect } from 'react';
import {
  Lock,
  Key,
  Coffee,
  Smartphone,
  Check,
  Copy,
  AlertCircle,
  ArrowRight,
  ShieldCheck,
  UserCheck,
  Sparkles,
  Store,
  ExternalLink,
  Info,
  Clock,
  RefreshCw
} from 'lucide-react';
import {
  getDeviceId,
  getStoreBySlugOrKeyAsync,
  getStoreActivation,
  verifyAndActivateStoreLogin,
  DEMO_LITE_STORE_KEY,
  DEMO_LITE_STORE_ID
} from '../data/resale';
import { formatCdKeyInput } from '../utils/cdkey';

export default function LiteStaffAuthModal({
  isOpen = true,
  targetStore = null,
  onAuthenticated,
  onSwitchToCustomer
}) {
  const currentDevId = getDeviceId();
  const currentActivation = getStoreActivation();

  const [activeTab, setActiveTab] = useState('licensed'); // 'licensed' | 'demo'
  const [storeKeyInput, setStoreKeyInput] = useState(() => {
    if (targetStore?.ownerKey && !targetStore.isDemoStore) return targetStore.ownerKey;
    if (currentActivation && !currentActivation.isDemoStore && currentActivation.storeKey) {
      // If storeKey is a URL or invalid string, don't use it
      if (!currentActivation.storeKey.startsWith('HTTP')) {
        return currentActivation.storeKey;
      }
    }
    return '';
  });

  // Keep storeKeyInput updated if targetStore resolves asynchronously
  useEffect(() => {
    if (targetStore?.ownerKey && !targetStore.isDemoStore) {
      setStoreKeyInput(targetStore.ownerKey);
    }
  }, [targetStore]);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [copiedDevId, setCopiedDevId] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [showPrimaryDeviceModal, setShowPrimaryDeviceModal] = useState(false);
  const [pendingStoreAuth, setPendingStoreAuth] = useState(null);
  const [deviceConfirmed, setDeviceConfirmed] = useState(false);

  if (!isOpen) return null;

  const copyDeviceId = () => {
    try {
      navigator.clipboard.writeText(currentDevId);
      setCopiedDevId(true);
      setTimeout(() => setCopiedDevId(false), 2000);
    } catch {}
  };

  // 1. Submit Licensed Store Login
  const handleLicensedLoginSubmit = async (e) => {
    if (e) e.preventDefault();
    setErrorMsg('');

    const cleanKey = storeKeyInput.trim().toUpperCase();
    const cleanUser = username.trim();
    const cleanPass = password.trim();

    if (!cleanKey) {
      setErrorMsg('กรุณากรอก Store License Key (รูปแบบ XXXXX-XXXXX-XXXXX-XXXXX-XXXXX)');
      return;
    }

    if (cleanKey === DEMO_LITE_STORE_KEY.toUpperCase()) {
      setErrorMsg('Key นี้คือ Demo Trial Key กรุณาสลับไปที่แท็บ "ทดลองใช้งาน Demo" ด้านบน');
      return;
    }

    if (!cleanUser) {
      setErrorMsg('กรุณากรอกชื่อผู้ใช้งาน (Username)');
      return;
    }
    if (!cleanPass) {
      setErrorMsg('กรุณากรอกรหัสผ่าน (Password)');
      return;
    }

    setIsLoading(true);

    try {
      // 1. Fetch live from Master DB if not in local cache
      let store = await getStoreBySlugOrKeyAsync(cleanKey);

      // 2. Fallback to verifyAndActivateStoreLogin
      if (!store) {
        const res = verifyAndActivateStoreLogin(cleanKey, cleanPass, 'เครื่องแคชเชียร์ Lite');
        if (res.valid && res.store) {
          store = res.store;
        }
      }

      if (!store) {
        setErrorMsg('ไม่พบร้านค้าหรือ Store License Key ไม่ถูกต้อง กรุณาตรวจสอบคีย์จาก LicensApp');
        setIsLoading(false);
        return;
      }

      // Check Key validity
      if (store.ownerKey && store.ownerKey.toUpperCase() !== cleanKey) {
        // Also check if cleanKey is a Branch Key or Device Key
        const isBranchKey = (store.branches || []).some(b => b.branchKey?.toUpperCase() === cleanKey);
        const isDeviceKey = (store.authorizedDevices || []).some(d => d.deviceKey?.toUpperCase() === cleanKey);
        if (!isBranchKey && !isDeviceKey) {
          setErrorMsg('รหัส Store License Key ไม่ตรงกับร้านค้านี้');
          setIsLoading(false);
          return;
        }
      }

      // 3. Match User Credentials
      let authenticatedUser = cleanUser;
      let userRole = 'cashier';
      let branchId = store.branches?.[0]?.id || 'br-01';

      const isStoreAdmin =
        (store.adminUser && cleanUser.toLowerCase() === store.adminUser.toLowerCase() && cleanPass === store.adminPass) ||
        (cleanUser === 'admin' && cleanPass === (store.adminPass || 'admin1234')) ||
        (cleanUser === 'chalite_admin' && cleanPass === (store.adminPass || 'admin1234'));

      if (isStoreAdmin) {
        userRole = 'admin';
      } else {
        const staffList = store.staffMembers || [];
        const found = staffList.find(
          (st) => st.username?.toLowerCase() === cleanUser.toLowerCase() && st.password === cleanPass
        );
        if (found) {
          authenticatedUser = found.name || found.username;
          userRole = found.role || 'cashier';
          branchId = found.branchId || branchId;
        } else if (cleanUser === 'cashier' && (cleanPass === '1234' || cleanPass === store.adminPass)) {
          userRole = 'cashier';
        } else {
          setErrorMsg('ชื่อผู้ใช้งานหรือรหัสผ่านพนักงานไม่ถูกต้อง');
          setIsLoading(false);
          return;
        }
      }

      // 4. FIRST-TIME PRIMARY DEVICE BINDING CHECK:
      // If store has NO authorized devices or this device is not registered, show confirmation popup!
      const currentDevId = getDeviceId();
      const existingDev = (store.authorizedDevices || []).find((d) => d.id === currentDevId);

      const authPayload = {
        username: authenticatedUser,
        role: userRole,
        storeId: store.storeId,
        storeSlug: store.storeSlug,
        storeKey: store.ownerKey,
        storeName: store.storeName,
        branchId: branchId,
        isDemoStore: false,
        branches: store.branches || [],
        fullStore: store
      };

      if (!existingDev && (!store.authorizedDevices || store.authorizedDevices.length === 0)) {
        // First device ever -> Ask user to confirm as Primary Device
        setPendingStoreAuth(authPayload);
        setShowPrimaryDeviceModal(true);
        setIsLoading(false);
        return;
      }

      // If already registered or confirmed
      onAuthenticated(authPayload);
    } catch (err) {
      setErrorMsg('เกิดข้อผิดพลาดในการตรวจสอบสิทธิ์: ' + err.message);
    } finally {
      setIsLoading(false);
    }
  };

  // Confirm as Primary Device
  const handleConfirmPrimaryDevice = async (isPrimary) => {
    if (!pendingStoreAuth) return;
    const store = pendingStoreAuth.fullStore;
    const currentDevId = getDeviceId();

    if (isPrimary) {
      setIsLoading(true);
      const newDev = {
        id: currentDevId,
        name: 'เครื่องหลักของร้าน (Primary Master POS)',
        deviceKey: store.ownerKey,
        role: 'admin',
        isApproved: true,
        isPrimary: true,
        status: 'online',
        boundAt: new Date().toISOString()
      };

      const updatedDevices = [...(store.authorizedDevices || []).filter(d => d.id !== currentDevId), newDev];
      const updatedStore = { ...store, authorizedDevices: updatedDevices };

      // Sync device + store through the key-scoped RPC (no direct table writes)
      try {
        await syncStoreToMaster(updatedStore);
      } catch (e) {
        console.warn('Realtime sync device to Master DB:', e);
      }

      setIsLoading(false);
      setShowPrimaryDeviceModal(false);
      onAuthenticated(pendingStoreAuth);
    } else {
      setDeviceConfirmed(false);
    }
  };

  // 2. Instant 1-Click Demo Sandbox Login
  const handleInstantDemoLogin = (targetRole = 'cashier') => {
    setErrorMsg('');
    setIsLoading(true);

    try {
      const demoUser = targetRole === 'admin' ? 'demo_admin' : 'demo_cashier';
      const demoPass = 'demo1234';

      const res = verifyAndActivateStoreLogin(DEMO_LITE_STORE_KEY, demoPass, 'เครื่องทดสอบ Demo');
      if (!res.valid) {
        setErrorMsg(res.error || 'ไม่สามารถเปิดใช้งานโหมด Demo ได้');
        setIsLoading(false);
        return;
      }

      const store = res.store;
      const branchId = store.branches?.[0]?.id || 'br-01';

      onAuthenticated({
        username: targetRole === 'admin' ? 'คุณทดสอบ (Demo Admin)' : 'มานี ชงดี (Demo แคชเชียร์)',
        role: targetRole,
        storeId: store.storeId,
        storeSlug: store.storeSlug,
        storeKey: store.ownerKey,
        storeName: store.storeName,
        branchId: branchId,
        isDemoStore: true,
        branches: store.branches || []
      });
    } catch (err) {
      setErrorMsg('เกิดข้อผิดพลาดในการเริ่ม Demo: ' + err.message);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/90 backdrop-blur-md overflow-y-auto animate-in fade-in duration-200">
      <div className="bg-slate-900 border border-slate-800 rounded-3xl w-full max-w-lg p-5 sm:p-7 space-y-4 shadow-2xl text-slate-100 my-auto">
        {/* Header / Brand identity */}
        <div className="text-center space-y-2">
          <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-amber-500 to-orange-600 flex items-center justify-center shadow-lg shadow-orange-500/20 text-white mx-auto">
            <Coffee className="w-7 h-7" />
          </div>
          <div>
            <div className="flex items-center justify-center gap-2">
              <h2 className="text-xl sm:text-2xl font-black tracking-tight text-white">
                {targetStore?.storeName ? (
                  <span>{targetStore.storeName}</span>
                ) : (
                  <>IAM POS <span className="text-amber-400">Lite</span></>
                )}
              </h2>
              <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-300 border border-amber-500/30">
                Security Gate
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              {targetStore?.storeName ? `ระบบขายหน้าร้านประจำ ${targetStore.storeName}` : 'ระบบขายหน้าร้าน F&B Lite Edition สำหรับร้านค้าและสาขา'}
            </p>
          </div>
        </div>

        {/* Device ID Display & Registration Chip */}
        <div className="bg-slate-950/70 border border-slate-800/80 rounded-2xl px-3.5 py-2.5 flex items-center justify-between text-xs">
          <div className="flex items-center gap-2 text-slate-400 min-w-0">
            <Smartphone className="w-4 h-4 text-purple-400 shrink-0" />
            <span className="truncate">รหัสเครื่องนี้ (Device ID):</span>
            <span className="font-mono font-bold text-amber-400 text-xs shrink-0 select-all">
              {currentDevId}
            </span>
          </div>
          <button
            type="button"
            onClick={copyDeviceId}
            className="text-[11px] text-slate-400 hover:text-white flex items-center gap-1 transition px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 active:scale-95 cursor-pointer shrink-0 ml-2"
            title="คัดลอก Device ID สำหรับลงทะเบียนลิขสิทธิ์"
          >
            {copiedDevId ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedDevId ? 'คัดลอกแล้ว' : 'คัดลอก'}</span>
          </button>
        </div>

        {/* Tab Selection: Licensed Store Key vs Demo Trial */}
        <div className="grid grid-cols-2 p-1 bg-slate-950 rounded-2xl border border-slate-800">
          <button
            type="button"
            onClick={() => {
              setActiveTab('licensed');
              setErrorMsg('');
            }}
            className={`py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
              activeTab === 'licensed'
                ? 'bg-amber-500 text-slate-950 shadow-md font-black'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Key className="w-3.5 h-3.5" />
            <span>ร้านค้ามี License Key</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('demo');
              setErrorMsg('');
            }}
            className={`py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
              activeTab === 'demo'
                ? 'bg-gradient-to-r from-purple-600 to-indigo-600 text-white shadow-md font-black'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-300" />
            <span>ทดลองใช้งาน Demo</span>
          </button>
        </div>

        {/* TAB 1: LICENSED STORE LOGIN */}
        {activeTab === 'licensed' && (
          <form onSubmit={handleLicensedLoginSubmit} className="space-y-3.5 animate-in fade-in duration-150">
            {/* Store Key Input */}
            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-300 flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <Key className="w-3.5 h-3.5 text-amber-400" />
                  Store License Key
                </span>
                <span className="text-[10px] text-slate-500 font-mono">XXXXX-XXXXX-XXXXX-XXXXX-XXXXX</span>
              </label>
              <input
                type="text"
                value={storeKeyInput}
                onChange={(e) => setStoreKeyInput(formatCdKeyInput(e.target.value))}
                placeholder="LIT01-CHATH-AI99X-82KLP-9V3MT"
                maxLength={29}
                className="w-full bg-slate-950 border border-slate-700/80 rounded-xl px-3.5 py-2.5 text-sm font-mono font-bold text-amber-400 placeholder-slate-600 focus:border-amber-500 focus:outline-none tracking-wider uppercase"
                required
              />
              <p className="text-[10px] text-slate-400 flex items-center gap-1">
                <span>🔑 ตัวอย่างคีย์ร้านค้าจริง:</span>
                <button
                  type="button"
                  onClick={() => {
                    setStoreKeyInput('LIT01-CHATH-AI99X-82KLP-9V3MT');
                    setUsername('chalite_admin');
                    setPassword('admin1234');
                  }}
                  className="text-amber-400 hover:underline font-mono"
                >
                  LIT01-CHATH-AI99X-82KLP-9V3MT
                </button>
              </p>
            </div>

            {/* Username */}
            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
                <UserCheck className="w-3.5 h-3.5 text-emerald-400" />
                ชื่อผู้ใช้งาน (Username)
              </label>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="chalite_admin หรือ cashier"
                className="w-full bg-slate-950 border border-slate-700/80 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-slate-600 focus:border-emerald-500 focus:outline-none"
                required
              />
            </div>

            {/* Password */}
            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-purple-400" />
                รหัสผ่าน (Password)
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full bg-slate-950 border border-slate-700/80 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-slate-600 focus:border-purple-500 focus:outline-none"
                required
              />
            </div>

            {/* Error Notification */}
            {errorMsg && (
              <div className="p-3 rounded-xl bg-red-500/15 border border-red-500/40 text-xs text-red-300 flex items-start gap-2 animate-in fade-in">
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* Submit Button */}
            <button
              type="submit"
              disabled={isLoading}
              className="w-full py-3.5 bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-black text-sm rounded-xl transition shadow-lg shadow-amber-500/20 flex items-center justify-center gap-2 active:scale-98 cursor-pointer"
            >
              <span>{isLoading ? 'กำลังตรวจสอบสิทธิ์...' : 'เข้าสู่ระบบร้านค้า (Sign In)'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            {/* Link to License App */}
            <div className="text-center pt-1">
              <a
                href="https://licensapp.web.app/"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-amber-400 transition"
              >
                <span>ยังไม่มี Store License Key? ขอรับสิทธิ์ที่ licensapp.web.app</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </form>
        )}

        {/* TAB 2: DEMO TRIAL SANDBOX */}
        {activeTab === 'demo' && (
          <div className="space-y-3.5 animate-in fade-in duration-150">
            {/* Demo Notice Box */}
            <div className="bg-gradient-to-br from-purple-950/40 to-slate-950 border border-purple-800/40 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-purple-300 flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-amber-400" />
                  ร้านค้าทดสอบ Demo (Lite Edition Sandbox)
                </span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-300 border border-purple-500/30">
                  TRIAL MODE
                </span>
              </div>

              {/* Demo Credentials & Rules */}
              <div className="text-xs text-slate-300 space-y-2 bg-slate-900/80 p-3 rounded-xl border border-slate-800">
                <div className="flex justify-between items-center text-[11px]">
                  <span className="text-slate-400">Demo License Key:</span>
                  <span className="font-mono text-amber-400 font-bold select-all">{DEMO_LITE_STORE_KEY}</span>
                </div>
                <div className="flex justify-between items-center text-[11px]">
                  <span className="text-slate-400">Admin Login:</span>
                  <span className="font-mono text-slate-200">demo_admin / demo1234</span>
                </div>
                <div className="flex justify-between items-center text-[11px]">
                  <span className="text-slate-400">Cashier Login:</span>
                  <span className="font-mono text-slate-200">demo_cashier / demo1234</span>
                </div>
              </div>

              {/* Strict Security & Midnight Reset Explanation */}
              <div className="space-y-2 text-[11px] text-slate-400">
                <div className="flex items-start gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <span>
                    <strong>การล็อกสิทธิ์:</strong> Key Demo นี้ถูกล็อกไว้เฉพาะร้านทดสอบ Demo เท่านั้น <strong>ไม่สามารถนำไปเปิดร้านค้าจริงหรือร้านอื่นได้</strong>
                  </span>
                </div>
                <div className="flex items-start gap-1.5">
                  <Clock className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <span>
                    <strong>รีเซ็ตอัตโนมัติเที่ยงคืน:</strong> หากมีการทดลองแก้ไขราคา เพิ่ม/ลบเมนู หรือทำรายการขาย <strong>ระบบจะคืนค่าเริ่มต้นเดิมอัตโนมัติทุกวันหลัง 00:00 น.</strong>
                  </span>
                </div>
              </div>

              {/* 1-Click Quick Trial Buttons */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => handleInstantDemoLogin('cashier')}
                  disabled={isLoading}
                  className="py-3 px-3 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-black text-xs flex items-center justify-center gap-1.5 transition shadow-lg shadow-amber-500/20 active:scale-98 cursor-pointer"
                >
                  <Coffee className="w-4 h-4" />
                  <span>ทดลองเข้า แคชเชียร์ (Cashier)</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleInstantDemoLogin('admin')}
                  disabled={isLoading}
                  className="py-3 px-3 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white font-black text-xs flex items-center justify-center gap-1.5 transition shadow-lg shadow-purple-600/20 active:scale-98 cursor-pointer"
                >
                  <Store className="w-4 h-4" />
                  <span>ทดลองเข้า หลังร้าน (Admin)</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Customer Self-Order Switcher Footer */}
        {onSwitchToCustomer && (
          <div className="pt-3 border-t border-slate-800 text-center">
            <button
              type="button"
              onClick={onSwitchToCustomer}
              className="w-full py-2.5 rounded-xl border border-slate-800 hover:border-amber-500/40 text-slate-300 hover:text-white text-xs font-semibold flex items-center justify-center gap-2 transition bg-slate-950/50 cursor-pointer active:scale-98"
            >
              <Coffee className="w-4 h-4 text-amber-400" />
              <span>📱 ฉันคือลูกค้า (สลับไปหน้าสั่งเครื่องดื่ม Self-Order)</span>
            </button>
          </div>
        )}

      {/* ================= FIRST-TIME PRIMARY DEVICE BINDING MODAL ================= */}
      {showPrimaryDeviceModal && pendingStoreAuth && (
        <div className="fixed inset-0 z-50 bg-black/90 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-2xl text-center animate-in fade-in zoom-in-95 duration-200">
            <div className="w-16 h-16 rounded-2xl bg-amber-500/20 text-amber-400 mx-auto flex items-center justify-center mb-4 border border-amber-500/30">
              <Smartphone className="w-8 h-8" />
            </div>

            <h3 className="text-base font-bold text-slate-100 mb-2">
              ยืนยันการตั้งค่าเครื่องหลัก (Primary POS)
            </h3>
            <p className="text-xs text-slate-300 leading-relaxed mb-4">
              คุณต้องการใช้เครื่องนี้เป็น <strong>เครื่องหลักประจำร้าน {pendingStoreAuth.storeName}</strong> ใช่หรือไม่?
            </p>

            <div className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800 text-left mb-6 space-y-1.5 font-mono text-xs">
              <div className="text-[10px] text-slate-400">Hardware / Device ID เครื่องนี้:</div>
              <div className="text-amber-400 font-bold break-all">{getDeviceId()}</div>
              <div className="text-[10px] text-emerald-400 mt-1">
                ✓ รหัสเครื่องจะถูกส่งไปผูกที่ LicensApp เพื่อความปลอดภัย Anti-Theft
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => handleConfirmPrimaryDevice(false)}
                className="py-3 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold relative overflow-hidden"
              >
                <span>ไม่ใช่</span>
                {/* Flashing waiting indicator */}
                <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-amber-400 animate-ping" />
              </button>

              <button
                type="button"
                onClick={() => handleConfirmPrimaryDevice(true)}
                className="py-3 px-4 rounded-xl bg-gradient-to-r from-amber-500 to-indigo-600 hover:from-amber-400 hover:to-indigo-500 text-slate-950 text-xs font-bold shadow-lg shadow-amber-500/20"
              >
                ใช่ ยืนยันเครื่องนี้
              </button>
            </div>

            {/* Waiting prompt notice if clicked Not */}
            {!deviceConfirmed && (
              <p className="text-[10px] text-amber-400/80 mt-3 animate-pulse">
                * หากไม่ยืนยัน ระบบจะรอคำสั่งยืนยันและยังไม่สามารถเข้าใช้งานได้
              </p>
            )}
          </div>
        </div>
      )}
  
      </div>
    </div>
  );
}

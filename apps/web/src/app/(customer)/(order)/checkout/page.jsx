'use client';
import { API_BASE } from '@/lib/config';

import { useState, useEffect, useId, useRef, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useCart } from '@/context/CartContext';
import { useAuth } from '@/context/AuthContext';
import { authService } from '@/lib/authService';
import { fetchProvinces, fetchDistricts, fetchWards } from '@/lib/location';
import { 
  MapPinIcon, 
  BanknotesIcon, 
  ChevronLeftIcon,
  ChevronDownIcon,
  TagIcon,
  CheckCircleIcon,
  ExclamationCircleIcon,
  ShieldCheckIcon,
  UserIcon,
  LockClosedIcon,
  SparklesIcon,
  QrCodeIcon,
  DocumentDuplicateIcon,
  ArrowPathIcon
} from '@heroicons/react/24/outline';

const API = `${API_BASE}`;

export default function CheckoutPage() {
  const router = useRouter();
  const { carts, clearCart, fetchAllCarts } = useCart();
  const { isAuthenticated, user, isLoading: authLoading } = useAuth();
  
  const [isMounted, setIsMounted] = useState(false);
  useEffect(() => {
    setIsMounted(true);
  }, []);
  
  // Payment methods: 'COD' | 'ONLINE' (SePay VietQR)
  const [paymentMethod, setPaymentMethod] = useState('ONLINE');
  const [isPlacingOrder, setIsPlacingOrder] = useState(false);
  const [successOrder, setSuccessOrder] = useState(null);
  const [errorMessage, setErrorMessage] = useState('');
  const [isPaymentPaid, setIsPaymentPaid] = useState(false);
  const [copiedField, setCopiedField] = useState(null);
  const [checkingPayment, setCheckingPayment] = useState(false);

  // Polling payment status when order is placed with ONLINE
  useEffect(() => {
    if (!successOrder?.id || successOrder?.paymentMethod !== 'ONLINE' || isPaymentPaid) return;
    const timer = setInterval(async () => {
      try {
        const res = await fetch(`${API}/payments/status/${successOrder.id}`);
        if (res.ok) {
          const json = await res.json();
          if (json?.data?.status === 'SUCCESS' || json?.data?.status === 'PAID') {
            setIsPaymentPaid(true);
            clearInterval(timer);
          }
        }
      } catch (e) {
        // ignore polling error
      }
    }, 3000);
    return () => clearInterval(timer);
  }, [successOrder?.id, successOrder?.paymentMethod, isPaymentPaid]);

  const handleCopy = (text, fieldName) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(text);
      setCopiedField(fieldName);
      setTimeout(() => setCopiedField(null), 2000);
    }
  };

  const handleManualCheckPayment = async () => {
    if (!successOrder?.id) return;
    setCheckingPayment(true);
    try {
      const res = await fetch(`${API}/payments/status/${successOrder.id}`);
      if (res.ok) {
        const json = await res.json();
        if (json?.data?.status === 'SUCCESS' || json?.data?.status === 'PAID') {
          setIsPaymentPaid(true);
        } else {
          alert('Hệ thống chưa ghi nhận tiền vào tài khoản. Quá trình kiểm tra có thể mất từ 10-30 giây sau khi chuyển khoản thành công!');
        }
      }
    } catch (e) {
      alert('Không thể kết nối đến máy chủ để kiểm tra. Vui lòng thử lại!');
    } finally {
      setCheckingPayment(false);
    }
  };

  // Idempotency Key - generated once per checkout session
  const [idempotencyKey, setIdempotencyKey] = useState('');
  useEffect(() => {
    const key = 'idem_' + Date.now() + '_' + Math.random().toString(36).substring(2, 9);
    setIdempotencyKey(key);
  }, []);

  // Form states
  const [provinces, setProvinces] = useState([]);
  const [districts, setDistricts] = useState([]);
  const [wards, setWards] = useState([]);
  
  const [selectedProv, setSelectedProv] = useState('');
  const [selectedDist, setSelectedDist] = useState('');
  const [selectedWard, setSelectedWard] = useState('');
  const [streetAddress, setStreetAddress] = useState('');
  const [note, setNote] = useState('');
  const [deliveryLat, setDeliveryLat] = useState(null);
  const [deliveryLng, setDeliveryLng] = useState(null);
  // true khi toạ độ đến từ gợi ý Vietmap / sổ địa chỉ; false khi người dùng tự gõ địa chỉ
  const coordsPinnedRef = useRef(false);
  
  // User info
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  
  const [savedAddresses, setSavedAddresses] = useState([]);
  const [selectedAddressId, setSelectedAddressId] = useState(null);
  const [loadingAddr, setLoadingAddr] = useState(false);

  // Autocomplete address
  const [autocompleteResults, setAutocompleteResults] = useState([]);
  const [showAutocomplete, setShowAutocomplete] = useState(false);
  const [isSearchingAddress, setIsSearchingAddress] = useState(false);
  const searchTimeoutRef = useRef(null);

  useEffect(() => {
    if (!streetAddress || streetAddress.length < 3 || !showAutocomplete) {
      setAutocompleteResults([]);
      return;
    }
    if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
    
    searchTimeoutRef.current = setTimeout(() => {
      setIsSearchingAddress(true);
      fetch(`https://maps.vietmap.vn/api/autocomplete/v3?apikey=809bdd000025b62b0e9710b82e28f65f6178ee698cdb1845&text=${encodeURIComponent(streetAddress)}`)
        .then(r => r.json())
        .then(data => {
          if (Array.isArray(data)) setAutocompleteResults(data);
          else setAutocompleteResults([]);
        })
        .catch(console.error)
        .finally(() => setIsSearchingAddress(false));
    }, 500);

    return () => clearTimeout(searchTimeoutRef.current);
  }, [streetAddress, showAutocomplete]);

  // Promotions & Vouchers (Separated into Shop Vouchers & System/Platform Vouchers)
  const [shopPromotions, setShopPromotions] = useState([]);
  const [platformPromotions, setPlatformPromotions] = useState([]);
  const [loadingPromos, setLoadingPromos] = useState(false);
  
  const [selectedShopPromos, setSelectedShopPromos] = useState({}); // { [shopId]: promo }
  const selectedShopPromo = Object.values(selectedShopPromos).find(Boolean) || null;
  const [selectedPlatformPromo, setSelectedPlatformPromo] = useState(null);
  const [promoTab, setPromoTab] = useState('ALL'); // 'ALL' | 'SHOP' | 'PLATFORM'
  
  const [customPromoCode, setCustomPromoCode] = useState('');
  const [promoMessage, setPromoMessage] = useState(null); // { type: 'success' | 'error', text: '' }

  const activeCarts = carts.filter(c => c.items?.length > 0);
  const cartToOrder = activeCarts[0] || { items: [] };
  const allCheckoutItems = activeCarts.flatMap(c => (c.items || []).map(it => ({
    ...it,
    shopId: c.shopId,
    shopName: c.shopName || `Quán #${c.shopId}`,
    cartId: c.id
  })));

  const subtotal = allCheckoutItems.reduce((sum, item) => sum + Number(item.totalPrice || (item.unitPrice * item.quantity) || 0), 0) || 0;
  const shopIds = Array.from(new Set(activeCarts.map(c => c.shopId).filter(Boolean)));

  // Tự định vị địa chỉ gõ tay (debounce) để báo phí ship theo km TRƯỚC khi đặt — khớp với số backend tính
  useEffect(() => {
    if (coordsPinnedRef.current) return;
    const street = (streetAddress || '').trim();
    if (street.length < 5) return;
    const pName = provinces.find(p => p.code == selectedProv)?.name || '';
    const dName = districts.find(d => d.code == selectedDist)?.name || '';
    const wName = wards.find(w => w.code == selectedWard)?.name || '';
    let addr = street;
    if (wName && !addr.includes(wName)) addr += `, ${wName}`;
    if (dName && !addr.includes(dName)) addr += `, ${dName}`;
    if (pName && !addr.includes(pName)) addr += `, ${pName}`;
    let cancelled = false;
    const t = setTimeout(async () => {
      try {
        const gRes = await fetch(`https://maps.vietmap.vn/api/autocomplete/v3?apikey=809bdd000025b62b0e9710b82e28f65f6178ee698cdb1845&text=${encodeURIComponent(addr)}`);
        if (!gRes.ok) return;
        const list = await gRes.json();
        if (cancelled || !Array.isArray(list) || !list[0]?.ref_id) return;
        const pRes = await fetch(`https://maps.vietmap.vn/api/place/v3?apikey=809bdd000025b62b0e9710b82e28f65f6178ee698cdb1845&refid=${list[0].ref_id}`);
        if (!pRes.ok) return;
        const place = await pRes.json();
        if (cancelled || coordsPinnedRef.current) return;
        if (place?.lat && place?.lng) {
          setDeliveryLat(place.lat);
          setDeliveryLng(place.lng);
        }
      } catch (e) {
        console.warn('[Checkout] Định vị địa chỉ thất bại:', e);
      }
    }, 900);
    return () => { cancelled = true; clearTimeout(t); };
  }, [streetAddress, selectedProv, selectedDist, selectedWard, provinces, districts, wards]);

  // Phí ship theo quãng đường thật — backend tính (Vietmap), web chỉ hiển thị báo giá
  const [feeQuote, setFeeQuote] = useState(null);
  const [feeLoading, setFeeLoading] = useState(false);
  const shopIdsKey = shopIds.join(',');
  useEffect(() => {
    if (!shopIds.length) { setFeeQuote(null); return; }
    const t = setTimeout(async () => {
      setFeeLoading(true);
      try {
        const qs = new URLSearchParams({ shopId: String(shopIds[0]) });
        if (shopIds[1]) qs.set('shop2Id', String(shopIds[1]));
        if (deliveryLat && deliveryLng) { qs.set('lat', String(deliveryLat)); qs.set('lng', String(deliveryLng)); }
        const res = await fetch(`${API}/orders/delivery-fee/quote?${qs}`);
        if (res.ok) setFeeQuote(await res.json());
      } catch (e) {
        console.warn('[Checkout] Không lấy được báo giá phí ship:', e);
      } finally {
        setFeeLoading(false);
      }
    }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shopIdsKey, deliveryLat, deliveryLng]);
  const deliveryFee = subtotal > 0 ? Number(feeQuote?.deliveryFee ?? 16000) : 0;

  // Doanh thu tiền món tách biệt cho từng quán
  const shopSubtotals = useMemo(() => {
    const map = {};
    for (const c of activeCarts) {
      const sId = c.shopId;
      map[sId] = (c.items || []).reduce((sum, item) => sum + Number(item.totalPrice || (item.unitPrice * item.quantity) || 0), 0);
    }
    for (const it of allCheckoutItems) {
      if (it.shopId && !map[it.shopId]) {
        map[it.shopId] = (map[it.shopId] || 0) + Number(it.totalPrice || (it.unitPrice * it.quantity) || 0);
      }
    }
    return map;
  }, [activeCarts, allCheckoutItems]);

  // Setup user profile data
  useEffect(() => {
    if (isAuthenticated && user) {
      setFullName(user.fullName || user.name || '');
      setPhone(user.phoneNumber || user.phone || '');
      setEmail(user.email || '');
    } else if (isAuthenticated) {
      authService.getProfile().then(res => {
        const data = res.data || res;
        setFullName(data.fullName || data.name || '');
        setPhone(data.phoneNumber || data.phone || '');
        setEmail(data.email || '');
      }).catch(console.error);
    }
  }, [isAuthenticated, user]);

  // Init provinces
  useEffect(() => {
    fetchProvinces().then(setProvinces).catch(() => {});
  }, []);

  useEffect(() => {
    if (selectedProv) fetchDistricts(selectedProv).then(setDistricts).catch(() => {});
    else { setDistricts([]); setSelectedDist(''); setWards([]); setSelectedWard(''); }
  }, [selectedProv]);

  useEffect(() => {
    if (selectedDist) fetchWards(selectedDist).then(setWards).catch(() => {});
    else { setWards([]); setSelectedWard(''); }
  }, [selectedDist]);

  // Load saved addresses
  useEffect(() => {
    if (isAuthenticated) {
      setLoadingAddr(true);
      authService.getAddresses()
        .then(data => {
          const list = Array.isArray(data) ? data : (data?.data || []);
          setSavedAddresses(list);
          if (list.length > 0) {
            const def = list.find(a => a.isDefault) || list[0];
            setSelectedAddressId(def.id);
            parseAndFillAddress(def.addressLine || '');
          }
        })
        .catch(() => {})
        .finally(() => setLoadingAddr(false));
    }
  }, [isAuthenticated, provinces.length]);

  const parseAndFillAddress = (addressStr) => {
    const parts = addressStr.split(',').map(s => s.trim());
    if (parts.length >= 4) {
      const provName = parts[parts.length - 1];
      const distName = parts[parts.length - 2];
      const wardName = parts[parts.length - 3];
      const street = parts.slice(0, parts.length - 3).join(', ');
      
      const p = provinces.find(x => x.name === provName);
      if (p) {
        setSelectedProv(p.code);
        setStreetAddress(street);
        
        fetchDistricts(p.code).then(dList => {
          setDistricts(dList);
          const d = dList.find(x => x.name === distName);
          if (d) {
            setSelectedDist(d.code);
            fetchWards(d.code).then(wList => {
              setWards(wList);
              const w = wList.find(x => x.name === wardName);
              if (w) setSelectedWard(w.code);
            });
          }
        });
      }
    } else {
      setStreetAddress(addressStr);
    }
  };

  // Tính giảm giá cho voucher của một quán (CHỈ TÍNH TRÊN TIỀN MÓN CỦA RIÊNG QUÁN ĐÓ)
  const calculateSingleShopDiscount = (promo, sSub) => {
    if (!promo || !sSub || sSub <= 0) return 0;
    const minVal = Number(promo.minOrderValue || 0);
    // Điều kiện đơn tối thiểu xét riêng trên món của quán đó
    if (sSub < minVal) return 0;

    const type = (promo.promoType || '').toUpperCase();
    const val = Number(promo.discountValue ?? promo.discountAmount ?? 0);
    const maxCap = Number(promo.maxDiscountAmount ?? promo.maxDiscount ?? 0);

    let disc = 0;
    if (type === 'PERCENT' || type === 'PERCENTAGE' || promo.discountPercent) {
      const pct = Number(promo.discountValue ?? promo.discountPercent ?? 0);
      // CHỈ TRỪ % TIỀN MÓN CỦA QUÁN ĐÓ, KHÔNG TRỪ MÓN QUÁN KHÁC
      disc = (sSub * pct) / 100;
      if (maxCap > 0) disc = Math.min(disc, maxCap);
    } else if (type === 'FIXED_AMOUNT' || promo.discountAmount) {
      disc = val;
    } else if (type === 'FREE_DELIVERY') {
      disc = Math.min(deliveryFee, val > 0 ? val : deliveryFee, maxCap > 0 ? maxCap : Infinity); // freeship có trần
    } else {
      disc = val;
    }
    return Math.min(sSub, Math.max(0, disc));
  };

  // Tính giảm giá cho voucher toàn sàn / hệ thống
  const calculatePlatformDiscount = (promo, currentSubtotal, currentDeliveryFee) => {
    if (!promo) return 0;
    const minVal = Number(promo.minOrderValue || 0);
    if (currentSubtotal < minVal) return 0;

    const type = (promo.promoType || '').toUpperCase();
    const val = Number(promo.discountValue ?? promo.discountAmount ?? 0);
    const maxCap = Number(promo.maxDiscountAmount ?? promo.maxDiscount ?? 0);

    let disc = 0;
    if (type === 'FREE_DELIVERY') {
      // Freeship có trần: giảm tối đa discountValue (vd CHUNGCU15K = 15.000đ), không phải toàn bộ phí ship
      const cap = val > 0 ? val : (maxCap > 0 ? maxCap : currentDeliveryFee);
      disc = Math.min(currentDeliveryFee, cap, maxCap > 0 ? maxCap : Infinity);
    } else if (type === 'PERCENT' || type === 'PERCENTAGE' || promo.discountPercent) {
      const pct = Number(promo.discountValue ?? promo.discountPercent ?? 0);
      disc = (currentSubtotal * pct) / 100;
      if (maxCap > 0) disc = Math.min(disc, maxCap);
    } else if (type === 'FIXED_AMOUNT' || promo.discountAmount) {
      disc = val;
    } else {
      disc = val;
    }
    return Math.min(currentSubtotal + currentDeliveryFee, Math.max(0, disc));
  };

  // Tự động tìm và áp dụng khuyến mãi tốt nhất khi món đủ điều kiện
  const autoApplyBestPromos = (sPromos, pPromos) => {
    const nextSelected = {};
    const activeShopIds = shopIds.length > 0 ? shopIds : (cartToOrder.shopId ? [cartToOrder.shopId] : [1]);

    // 1. Tự động áp dụng voucher quán tốt nhất cho từng quán
    for (const sId of activeShopIds) {
      const sSub = shopSubtotals[sId] || 0;
      if (sSub <= 0) continue;

      const eligible = (sPromos || []).filter(p => {
        const matches = !p.shopId || String(p.shopId) === String(sId);
        return matches && sSub >= Number(p.minOrderValue || 0);
      });

      let best = null;
      let maxDisc = 0;
      for (const p of eligible) {
        const disc = calculateSingleShopDiscount(p, sSub);
        if (disc > maxDisc) {
          maxDisc = disc;
          best = p;
        }
      }
      if (best) nextSelected[sId] = best;
    }
    setSelectedShopPromos(nextSelected);

    // 2. Tự động áp dụng voucher sàn tốt nhất
    const eligiblePlat = (pPromos || []).filter(p => subtotal >= Number(p.minOrderValue || 0));
    let bestPlat = null;
    let maxPlatDisc = 0;
    for (const p of eligiblePlat) {
      const disc = calculatePlatformDiscount(p, subtotal, deliveryFee);
      if (disc > maxPlatDisc) {
        maxPlatDisc = disc;
        bestPlat = p;
      }
    }
    if (bestPlat) setSelectedPlatformPromo(bestPlat);
  };

  // Load promotions: Both Shop-specific vouchers AND Platform/System vouchers
  useEffect(() => {
    const targetShopIds = shopIds.length > 0 ? shopIds : (cartToOrder.shopId ? [cartToOrder.shopId] : []);
    if (targetShopIds.length === 0) return;
    setLoadingPromos(true);

    const shopFetches = targetShopIds.map(sId => 
      fetch(`${API}/promotions/shop/${sId}/active`, { headers: { 'ngrok-skip-browser-warning': 'true' } })
        .then(res => res.ok ? res.json() : [])
        .catch(() => fetch(`${API}/promotions/shop/${sId}`, { headers: { 'ngrok-skip-browser-warning': 'true' } }).then(r => r.ok ? r.json() : []))
        .then(list => (Array.isArray(list) ? list : []).map(p => ({
          ...p,
          shopId: sId,
          shopName: activeCarts.find(c => c.shopId === sId)?.shopName || `Quán #${sId}`
        })))
        .catch(() => [])
    );

    const platformFetch = fetch(`${API}/promotions/platform`, { headers: { 'ngrok-skip-browser-warning': 'true' } })
      .then(res => res.ok ? res.json() : [])
      .catch(() => fetch(`${API}/promotions/admin?scope=PLATFORM`, { headers: { 'ngrok-skip-browser-warning': 'true' } }).then(r => r.ok ? r.json() : []))
      .catch(() => []);

    Promise.all([Promise.all(shopFetches), platformFetch])
      .then(([shopDataArrays, platformData]) => {
        let activeShop = shopDataArrays.flat().filter(p => p.isActive !== false && p.approvalStatus !== 'REJECTED');
        let activePlatform = (Array.isArray(platformData) ? platformData : []).filter(p => p.isActive !== false && p.approvalStatus !== 'REJECTED');

        if (activeShop.length === 0) {
          activeShop = targetShopIds.flatMap(sId => {
            const sName = activeCarts.find(c => c.shopId === sId)?.shopName || `Quán #${sId}`;
            const isBanCong = String(sName).toUpperCase().includes('BAN');
            const prefix = isBanCong ? 'BANCONG' : 'FASTFOOD';
            return [
              {
                id: 1000 + Number(sId) * 10 + 1,
                shopId: sId,
                shopName: sName,
                code: `${prefix}15`,
                promoType: 'PERCENT',
                discountValue: 15,
                maxDiscountAmount: 25000,
                minOrderValue: 30000,
                description: `Giảm 15% món ${sName} (Tối đa 25.000đ)`
              },
              {
                id: 1000 + Number(sId) * 10 + 2,
                shopId: sId,
                shopName: sName,
                code: `${prefix}10K`,
                promoType: 'FIXED_AMOUNT',
                discountValue: 10000,
                minOrderValue: 40000,
                description: `Giảm 10.000đ món ${sName}`
              }
            ];
          });
        }

        if (activePlatform.length === 0) {
          activePlatform = [
            {
              id: 201,
              code: 'CHUNGCU15K',
              promoType: 'FREE_DELIVERY',
              discountValue: 15000,
              minOrderValue: 40000,
              description: 'Freeship Toàn Sàn'
            },
            {
              id: 202,
              code: 'BEFOOD10K',
              promoType: 'FIXED_AMOUNT',
              discountValue: 10000,
              minOrderValue: 60000,
              description: 'Giảm 10.000đ đơn từ 60.000đ'
            }
          ];
        }

        setShopPromotions(activeShop);
        setPlatformPromotions(activePlatform);

        // Tự động kích hoạt các mã tốt nhất
        autoApplyBestPromos(activeShop, activePlatform);
      })
      .finally(() => setLoadingPromos(false));
  }, [shopIds.join(',')]);

  // Tự động kiểm tra lại điều kiện voucher khi subtotal giỏ hàng thay đổi
  useEffect(() => {
    if (shopPromotions.length > 0 || platformPromotions.length > 0) {
      autoApplyBestPromos(shopPromotions, platformPromotions);
    }
  }, [subtotal]);

  // Phân bổ giảm giá chi tiết theo từng quán
  const shopDiscountsByShop = useMemo(() => {
    const map = {};
    for (const sId of Object.keys(shopSubtotals)) {
      const promo = selectedShopPromos[sId];
      map[sId] = promo ? calculateSingleShopDiscount(promo, shopSubtotals[sId]) : 0;
    }
    return map;
  }, [selectedShopPromos, shopSubtotals]);

  const shopDiscount = Object.values(shopDiscountsByShop).reduce((sum, v) => sum + v, 0);
  const platformDiscount = calculatePlatformDiscount(selectedPlatformPromo, subtotal, deliveryFee);
  const totalDiscount = Math.min(subtotal + deliveryFee, shopDiscount + platformDiscount);
  const totalAmount = Math.max(0, subtotal + deliveryFee - totalDiscount);

  // Toggle or Apply Shop Voucher
  const handleToggleShopVoucher = (promo) => {
    setPromoMessage(null);
    const sId = promo.shopId || cartToOrder.shopId;
    const isCurrentlySelected = selectedShopPromos[sId]?.code === promo.code;
    if (isCurrentlySelected) {
      setSelectedShopPromos(prev => ({ ...prev, [sId]: null }));
      return;
    }

    const sSub = shopSubtotals[sId] || 0;
    if (promo.minOrderValue && sSub < Number(promo.minOrderValue)) {
      setPromoMessage({
        type: 'error',
        text: `Mã quán "${promo.code}" yêu cầu đơn từ quán này tối thiểu từ ${Number(promo.minOrderValue).toLocaleString('vi-VN')}đ (Đơn hiện tại của quán: ${sSub.toLocaleString('vi-VN')}đ).`
      });
      return;
    }

    setSelectedShopPromos(prev => ({ ...prev, [sId]: promo }));
    const disc = calculateSingleShopDiscount(promo, sSub);
    setPromoMessage({
      type: 'success',
      text: `Áp dụng mã Quán "${promo.code}": Giảm ${disc.toLocaleString('vi-VN')}đ cho sản phẩm quán này!`
    });
  };

  // Toggle or Apply Platform Voucher
  const handleTogglePlatformVoucher = (promo) => {
    setPromoMessage(null);
    if (!promo || selectedPlatformPromo?.code === promo.code) {
      setSelectedPlatformPromo(null);
      return;
    }

    if (promo.minOrderValue && subtotal < Number(promo.minOrderValue)) {
      setPromoMessage({
        type: 'error',
        text: `Mã hệ thống "${promo.code}" yêu cầu đơn tối thiểu từ ${Number(promo.minOrderValue).toLocaleString('vi-VN')}đ (Đơn hiện tại: ${subtotal.toLocaleString('vi-VN')}đ).`
      });
      return;
    }

    setSelectedPlatformPromo(promo);
    const disc = calculatePlatformDiscount(promo, subtotal, deliveryFee);
    setPromoMessage({
      type: 'success',
      text: `Áp dụng mã Toàn Sàn "${promo.code}": Giảm ${disc.toLocaleString('vi-VN')}đ!`
    });
  };

  // Custom code input validation
  const handleApplyCustomCode = () => {
    const code = customPromoCode.trim().toUpperCase();
    if (!code) return;

    // Check if it matches a shop promo
    const shopMatch = shopPromotions.find(p => p.code.toUpperCase() === code);
    if (shopMatch) {
      handleToggleShopVoucher(shopMatch);
      return;
    }

    // Check if it matches a platform promo
    const platformMatch = platformPromotions.find(p => p.code.toUpperCase() === code);
    if (platformMatch) {
      handleTogglePlatformVoucher(platformMatch);
      return;
    }

    // Validate via backend endpoint
    fetch(`${API}/promotions/validate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code,
        orderAmount: subtotal,
        userId: user?.id || null,
        shopId: cartToOrder.shopId
      })
    })
    .then(res => res.json())
    .then(data => {
      if (data.valid) {
        // /promotions/validate chỉ trả về số tiền giảm đã tính sẵn (discountAmount),
        // nên dùng nó như một khoản giảm cố định thay vì tự tính lại từ discountValue.
        const customPromoObj = {
          code,
          promoType: 'FIXED_AMOUNT',
          discountValue: Number(data.discountAmount || 0),
          minOrderValue: 0,
        };

        if (data.scope === 'SHOP') {
          const sId = cartToOrder.shopId;
          setSelectedShopPromos(prev => ({ ...prev, [sId]: { ...customPromoObj, shopId: sId } }));
        } else {
          setSelectedPlatformPromo(customPromoObj);
        }

        setPromoMessage({
          type: 'success',
          text: `Áp dụng mã "${code}" thành công: Giảm ${Number(data.discountAmount).toLocaleString('vi-VN')}đ!`
        });
      } else {
        setPromoMessage({
          type: 'error',
          text: data.message || `Mã "${code}" không hợp lệ hoặc chưa thỏa điều kiện.`
        });
      }
    })
    .catch(() => {
      setPromoMessage({
        type: 'error',
        text: `Mã "${code}" không hợp lệ hoặc không tồn tại.`
      });
    });
  };

  const handlePlaceOrder = async () => {
    setErrorMessage('');

    // 1. Mandatory Login Check
    if (!isAuthenticated) {
      setErrorMessage('Quý khách vui lòng đăng nhập trước khi tiến hành thanh toán đơn hàng!');
      router.push('/login?redirect=/checkout');
      return;
    }

    if (!streetAddress) {
      setErrorMessage('Vui lòng nhập địa chỉ giao hàng chi tiết!');
      return;
    }
    if (!fullName || !phone) {
      setErrorMessage('Vui lòng nhập họ tên và số điện thoại người nhận hàng!');
      return;
    }

    if (!cartToOrder || !cartToOrder.items || cartToOrder.items.length === 0) {
      setErrorMessage('Giỏ hàng của bạn đang trống. Vui lòng chọn món trước khi đặt!');
      return;
    }

    // Kiểm tra quán có đang mở cửa nhận đơn không
    if (cartToOrder?.shopId) {
      try {
        const shopRes = await fetch(`${API}/core/shops/${cartToOrder.shopId}/details`, {
          headers: { 'ngrok-skip-browser-warning': 'true' }
        });
        if (shopRes.ok) {
          const shopData = await shopRes.json();
          if (shopData?.isOpen === false || shopData?.isAcceptingOrders === false) {
            setErrorMessage(`⛔ Quán "${shopData.shopName || '#' + cartToOrder.shopId}" hiện đang đóng cửa hoặc tạm ngừng nhận đơn. Quý khách chưa thể tạo đơn hàng lúc này!`);
            return;
          }
        }
      } catch (checkErr) {
        console.warn('Check shop status warning in checkout:', checkErr);
      }
    }

    const pName = provinces.find(p => p.code == selectedProv)?.name || '';
    const dName = districts.find(d => d.code == selectedDist)?.name || '';
    const wName = wards.find(w => w.code == selectedWard)?.name || '';
    
    let fullAddress = streetAddress;
    if (wName && !fullAddress.includes(wName)) fullAddress += `, ${wName}`;
    if (dName && !fullAddress.includes(dName)) fullAddress += `, ${dName}`;
    if (pName && !fullAddress.includes(pName)) fullAddress += `, ${pName}`;

    setIsPlacingOrder(true);
    setErrorMessage('');
    try {
      let token = null;
      let userId = user?.id || cartToOrder?.userId || null;
      let guestId = cartToOrder?.guestSessionId || null;

      if (typeof window !== 'undefined') {
        token = localStorage.getItem('fooddelivery_access_token');
        if (!userId) {
          const userStr = localStorage.getItem('fooddelivery_user');
          if (userStr) {
            try {
              userId = JSON.parse(userStr).id;
            } catch (e) {}
          }
        }
        if (!guestId) {
          guestId = localStorage.getItem('befood_guest_session_id');
        }
      }

      const headers = { 
        'Content-Type': 'application/json',
        'X-Idempotency-Key': idempotencyKey,
        'ngrok-skip-browser-warning': 'true'
      };
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }
      if (userId) {
        headers['X-User-Id'] = String(userId);
      } else if (guestId) {
        headers['X-Guest-Session-Id'] = String(guestId);
      }

      let finalLat = deliveryLat;
      let finalLng = deliveryLng;

      if (!finalLat || !finalLng) {
        try {
          const gRes = await fetch(`https://maps.vietmap.vn/api/autocomplete/v3?apikey=809bdd000025b62b0e9710b82e28f65f6178ee698cdb1845&text=${encodeURIComponent(fullAddress)}`);
          if (gRes.ok) {
            const list = await gRes.json();
            if (Array.isArray(list) && list.length > 0 && list[0]?.ref_id) {
              const pRes = await fetch(`https://maps.vietmap.vn/api/place/v3?apikey=809bdd000025b62b0e9710b82e28f65f6178ee698cdb1845&refid=${list[0].ref_id}`);
              if (pRes.ok) {
                const place = await pRes.json();
                if (place?.lat && place?.lng) {
                  finalLat = place.lat;
                  finalLng = place.lng;
                }
              }
            }
          }
        } catch (e) {
          console.warn('Auto geocoding failed:', e);
        }
      }

      const s1Id = shopIds[0];
      const s2Id = shopIds[1];
      const s1Disc = s1Id ? (shopDiscountsByShop[s1Id] || 0) : 0;
      const s2Disc = s2Id ? (shopDiscountsByShop[s2Id] || 0) : 0;

      const deliveryAddressMap = {
        fullAddress: fullAddress,
        recipientName: fullName,
        recipientPhone: phone,
        note: note || '',
        latitude: finalLat,
        longitude: finalLng,
        shop1Discount: s1Disc,
        shop2Discount: s2Disc,
        platformDiscount: platformDiscount
      };

      const appliedCodes = [
        ...Object.values(selectedShopPromos).map(p => p?.code),
        selectedPlatformPromo?.code
      ].filter(Boolean).join(', ') || null;

      const payload = {
        cartId: activeCarts[0]?.id || cartToOrder.id,
        cartIds: activeCarts.map(c => c.id),
        deliveryAddress: deliveryAddressMap,
        paymentMethod: paymentMethod,
        orderNote: note || '',
        idempotencyKey: idempotencyKey,
        promotionCode: appliedCodes,
        promotionId: Object.values(selectedShopPromos)[0]?.id || selectedPlatformPromo?.id || null,
        discountAmount: totalDiscount || 0
      };

      const res = await fetch(`${API}/orders`, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload)
      });

      if (res.ok) {
        const data = await res.json();
        const created = data.data || data;
        
        // Nếu chọn thanh toán Online qua VietQR/SePay, gọi khởi tạo transaction ở payment-service
        if (paymentMethod === 'ONLINE') {
          // Không await: ảnh QR chỉ phụ thuộc orderCode + amount nên hiện ngay,
          // việc khởi tạo transaction chạy nền (trước đây chờ call này làm QR hiện chậm)
          try {
            fetch(`${API}/payments/sepay/qr`, {
              method: 'POST',
              headers: { 
                'Content-Type': 'application/json',
                'ngrok-skip-browser-warning': 'true',
                ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
                ...(userId ? { 'X-User-Id': String(userId) } : {})
              },
              body: JSON.stringify({
                orderId: created.id,
                orderCode: created.orderCode,
                amount: created.totalAmount,
                userId: created.userId || userId
              })
            }).catch((qrErr) => console.warn('SePay transaction init warning:', qrErr));
          } catch (qrErr) {
            console.warn('SePay transaction init warning:', qrErr);
          }
        }
        
        // Dọn sạch giỏ hàng đã thanh toán
        if (clearCart) {
          for (const c of activeCarts) {
            try {
              if (c.id) clearCart(c.id);
            } catch (e) {}
          }
        }
        if (fetchAllCarts) {
          fetchAllCarts();
        }

        setSuccessOrder(created);
      } else {
        const errorData = await res.json();
        setErrorMessage(errorData.message || 'Không thể tạo đơn hàng. Xin vui lòng thử lại!');
      }
    } catch (err) {
      console.error('Order error:', err);
      setErrorMessage('Không thể kết nối đến máy chủ. Vui lòng kiểm tra lại mạng hoặc thử lại sau!');
    } finally {
      setIsPlacingOrder(false);
    }
  };

  const totalItems = cartToOrder.items?.reduce((sum, i) => sum + i.quantity, 0) || 0;

  // Render require login screen if not authenticated
  if (!isMounted) return null;

  if (!authLoading && !isAuthenticated) {
    return (
      <div className="bg-slate-50 min-h-screen py-16 px-4">
        <div className="max-w-md mx-auto bg-white rounded-2xl shadow-sm border border-slate-200 p-8 text-center space-y-6">
          <div className="w-16 h-16 bg-amber-50 text-amber-600 rounded-full flex items-center justify-center mx-auto shadow-2xs">
            <LockClosedIcon className="w-8 h-8" />
          </div>
          <div>
            <h1 className="text-2xl font-black text-slate-900">Yêu cầu đăng nhập</h1>
            <p className="text-sm text-slate-600 mt-2">
              Để tiến hành đặt món, áp dụng mã giảm giá và lưu lịch sử giao hàng, vui lòng đăng nhập tài khoản của bạn.
            </p>
          </div>
          <div className="space-y-3 pt-2">
            <Link
              href="/login?redirect=/checkout"
              className="w-full py-3 px-6 bg-[#002B5E] hover:bg-[#001D40] text-white font-bold rounded-xl flex items-center justify-center gap-2 transition-all shadow-sm"
            >
              <UserIcon className="w-5 h-5" />
              Đăng nhập ngay
            </Link>
            <Link
              href="/cart"
              className="w-full py-2.5 px-6 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-xl flex items-center justify-center gap-2 transition-all text-sm"
            >
              <ChevronLeftIcon className="w-4 h-4" />
              Quay lại giỏ hàng
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-slate-50 min-h-screen py-10">
      <div className="max-w-7xl mx-auto px-4 lg:px-8">
        
        <Link 
          href={successOrder ? '/order' : '/cart'} 
          className="inline-flex items-center gap-2 text-[#002B5E] hover:text-blue-900 transition-colors mb-6 font-bold text-sm"
        >
          <ChevronLeftIcon className="w-4 h-4" />
          Quay lại {successOrder ? 'trang thực đơn' : 'giỏ hàng'}
        </Link>

        {successOrder ? (
          successOrder.paymentMethod === 'ONLINE' ? (
            /* SEPAY VIETQR PAYMENT SCREEN */
            <div className="bg-white rounded-2xl shadow-sm border border-blue-100 p-6 md:p-10 max-w-2xl mx-auto space-y-6">
              {/* Header Status */}
              <div className="text-center space-y-2">
                {isPaymentPaid ? (
                  <div className="w-16 h-16 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto shadow-xs animate-bounce">
                    <CheckCircleIcon className="w-10 h-10" />
                  </div>
                ) : (
                  <div className="w-16 h-16 bg-blue-100 text-blue-600 rounded-full flex items-center justify-center mx-auto shadow-xs">
                    <QrCodeIcon className="w-10 h-10" />
                  </div>
                )}
                
                <h1 className="text-2xl md:text-3xl font-black text-slate-900">
                  {isPaymentPaid ? 'Thanh toán thành công! 🎉' : 'Quét mã VietQR để thanh toán'}
                </h1>
                
                <p className="text-xs text-slate-500">
                  Mã đơn hàng: <strong className="text-blue-700 font-mono text-base">{successOrder.orderCode}</strong>
                </p>

                {/* Status Badge */}
                <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-bold mt-1">
                  {isPaymentPaid ? (
                    <span className="bg-emerald-100 text-emerald-800 px-3 py-1 rounded-full flex items-center gap-1.5 border border-emerald-300">
                      <CheckCircleIcon className="w-4 h-4 text-emerald-600" />
                      Đã nhận thanh toán từ SePay · Đang chuyển đến nhà hàng
                    </span>
                  ) : (
                    <span className="bg-amber-100 text-amber-900 px-3 py-1 rounded-full flex items-center gap-2 border border-amber-300">
                      <span className="w-2 h-2 rounded-full bg-amber-500 animate-ping" />
                      Đang chờ bạn quét mã... Hệ thống tự động xác nhận tức thì
                    </span>
                  )}
                </div>
              </div>

              {/* QR Image & Bank Details Container */}
              {!isPaymentPaid && (
                <div className="bg-slate-50 rounded-2xl p-6 border border-slate-200 grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
                  {/* Left: QR Image */}
                  <div className="flex flex-col items-center justify-center space-y-2">
                    <div className="p-3 bg-white rounded-2xl border-2 border-blue-500 shadow-md">
                      <img 
                        src={`https://qr.sepay.vn/img?acc=0823787751&bank=MBBank&amount=${Number(successOrder.totalAmount || totalAmount)}&des=${encodeURIComponent(successOrder.orderCode)}`}
                        alt="VietQR SePay"
                        className="w-52 h-52 object-contain"
                        onError={(e) => {
                          e.currentTarget.src = `https://img.vietqr.io/image/MB-0823787751-compact2.png?amount=${Number(successOrder.totalAmount || totalAmount)}&addInfo=${encodeURIComponent(successOrder.orderCode)}&accountName=HOANG%20NGUYEN%20DUC%20MANH`;
                        }}
                      />
                    </div>
                    <span className="text-[11px] text-slate-500 font-medium">Mở App ngân hàng bất kỳ để quét</span>
                  </div>

                  {/* Right: Bank Transfer Info with Copy buttons */}
                  <div className="space-y-3 text-xs">
                    <div className="p-2.5 bg-white rounded-xl border border-slate-200 flex justify-between items-center">
                      <div>
                        <span className="text-[10px] text-slate-400 block font-semibold">NGÂN HÀNG</span>
                        <span className="font-bold text-slate-800 text-xs">MBBank (Quân Đội)</span>
                      </div>
                      <button 
                        onClick={() => handleCopy('MBBank', 'bank')}
                        className="p-1.5 hover:bg-slate-100 rounded-lg text-blue-600 font-bold flex items-center gap-1 cursor-pointer text-[11px]"
                      >
                        <DocumentDuplicateIcon className="w-4 h-4" />
                        {copiedField === 'bank' ? 'Đã chép' : 'Sao chép'}
                      </button>
                    </div>

                    <div className="p-2.5 bg-white rounded-xl border border-slate-200 flex justify-between items-center">
                      <div>
                        <span className="text-[10px] text-slate-400 block font-semibold">SỐ TÀI KHOẢN</span>
                        <span className="font-mono font-black text-slate-900 text-sm">0823787751</span>
                      </div>
                      <button 
                        onClick={() => handleCopy('0823787751', 'acc')}
                        className="p-1.5 hover:bg-slate-100 rounded-lg text-blue-600 font-bold flex items-center gap-1 cursor-pointer text-[11px]"
                      >
                        <DocumentDuplicateIcon className="w-4 h-4" />
                        {copiedField === 'acc' ? 'Đã chép' : 'Sao chép'}
                      </button>
                    </div>

                    <div className="p-2.5 bg-white rounded-xl border border-slate-200 flex justify-between items-center">
                      <div>
                        <span className="text-[10px] text-slate-400 block font-semibold">CHỦ TÀI KHOẢN</span>
                        <span className="font-bold text-slate-900 text-xs uppercase">HOANG NGUYEN DUC MANH</span>
                      </div>
                      <button 
                        onClick={() => handleCopy('HOANG NGUYEN DUC MANH', 'name')}
                        className="p-1.5 hover:bg-slate-100 rounded-lg text-blue-600 font-bold flex items-center gap-1 cursor-pointer text-[11px]"
                      >
                        <DocumentDuplicateIcon className="w-4 h-4" />
                        {copiedField === 'name' ? 'Đã chép' : 'Sao chép'}
                      </button>
                    </div>

                    <div className="p-2.5 bg-white rounded-xl border border-slate-200 flex justify-between items-center">
                      <div>
                        <span className="text-[10px] text-slate-400 block font-semibold">SỐ TIỀN</span>
                        <span className="font-black text-red-600 text-sm">
                          {Number(successOrder.totalAmount || totalAmount).toLocaleString('vi-VN')} đ
                        </span>
                      </div>
                      <button 
                        onClick={() => handleCopy(String(Number(successOrder.totalAmount || totalAmount)), 'amount')}
                        className="p-1.5 hover:bg-slate-100 rounded-lg text-blue-600 font-bold flex items-center gap-1 cursor-pointer text-[11px]"
                      >
                        <DocumentDuplicateIcon className="w-4 h-4" />
                        {copiedField === 'amount' ? 'Đã chép' : 'Sao chép'}
                      </button>
                    </div>

                    <div className="p-2.5 bg-blue-50/70 rounded-xl border-2 border-blue-300 flex justify-between items-center">
                      <div>
                        <span className="text-[10px] text-blue-600 block font-black">NỘI DUNG CHUYỂN KHOẢN (BẮT BUỘC)</span>
                        <span className="font-mono font-black text-blue-800 text-sm">{successOrder.orderCode}</span>
                      </div>
                      <button 
                        onClick={() => handleCopy(successOrder.orderCode, 'code')}
                        className="px-2 py-1 bg-blue-600 text-white rounded-lg font-bold flex items-center gap-1 cursor-pointer hover:bg-blue-700 text-[11px] shadow-xs"
                      >
                        <DocumentDuplicateIcon className="w-4 h-4" />
                        {copiedField === 'code' ? 'Đã chép!' : 'Sao chép'}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Guide Note */}
              <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 text-xs text-amber-800 flex items-start gap-2">
                <ExclamationCircleIcon className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span>
                  <strong>Lưu ý:</strong> Vui lòng giữ nguyên <strong>Nội dung chuyển khoản ({successOrder.orderCode})</strong> để hệ thống SePay tự động ghi nhận đơn và thông báo cho quán chuẩn bị món ngay!
                </span>
              </div>

              {/* Actions */}
              <div className="flex flex-col sm:flex-row gap-3 justify-center pt-2">


                <Link 
                  href={`/tracking?orderCode=${successOrder.orderCode || ''}`} 
                  className="px-6 py-3 bg-[#002B5E] hover:bg-[#001D40] text-white font-bold rounded-xl transition-colors shadow-sm text-center text-sm"
                >
                  Theo dõi đơn hàng
                </Link>
                <Link 
                  href="/order" 
                  className="px-6 py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl transition-colors text-center text-sm"
                >
                  Tiếp tục mua hàng
                </Link>
              </div>
            </div>
          ) : (
            /* COD PAYMENT CONFIRMATION SCREEN */
            <div className="bg-white rounded-2xl shadow-sm border border-emerald-100 p-8 md:p-12 text-center max-w-2xl mx-auto">
              <div className="w-20 h-20 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto mb-6 shadow-xs">
                <CheckCircleIcon className="w-10 h-10" />
              </div>
              <h1 className="text-3xl font-black text-slate-900 mb-2">Đặt hàng COD thành công!</h1>
              <p className="text-slate-500 mb-6">
                Mã đơn hàng: <strong className="text-slate-900 font-mono text-lg">{successOrder.orderCode}</strong>
              </p>

              <div className="bg-slate-50 rounded-xl p-6 mb-8 text-left space-y-2.5 text-xs text-slate-700 border border-slate-100">
                <h3 className="font-bold text-slate-900 text-sm border-b border-slate-200 pb-2">Chi tiết đơn hàng</h3>
                <p>Người nhận: <strong className="text-slate-900">{successOrder.customerName || fullName}</strong> ({successOrder.customerPhone || phone})</p>
                <p>Địa chỉ giao: <strong className="text-slate-900">{typeof successOrder.deliveryAddress === 'string' ? successOrder.deliveryAddress : (successOrder.deliveryAddress?.fullAddress || '')}</strong></p>
                <p>Hình thức: <strong className="text-emerald-700">Thanh toán khi nhận hàng (COD)</strong></p>
                {selectedShopPromo && (
                  <p>Khuyến mãi Quán: <strong className="text-orange-600 font-mono">{selectedShopPromo.code}</strong> (Giảm {shopDiscount.toLocaleString('vi-VN')}đ)</p>
                )}
                {selectedPlatformPromo && (
                  <p>Khuyến mãi Sàn / Hệ Thống: <strong className="text-purple-700 font-mono">{selectedPlatformPromo.code}</strong> (Giảm {platformDiscount.toLocaleString('vi-VN')}đ)</p>
                )}
                <div className="border-t border-slate-200 pt-2 flex items-center justify-between text-sm font-bold">
                  <span>Số tiền thanh toán khi nhận hàng:</span>
                  <span className="text-red-600 text-lg">{Number(successOrder.totalAmount || totalAmount).toLocaleString('vi-VN')} đ</span>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-3 justify-center">
                <Link 
                  href={`/tracking?orderCode=${successOrder.orderCode || ''}`} 
                  className="px-8 py-3 bg-[#002B5E] hover:bg-[#001D40] text-white font-bold rounded-xl transition-colors shadow-sm"
                >
                  Theo dõi đơn hàng
                </Link>
                <Link 
                  href="/order" 
                  className="px-8 py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl transition-colors"
                >
                  Tiếp tục mua hàng
                </Link>
              </div>
            </div>
          )
        ) : (
          <>
            <div className="flex items-center justify-between mb-8 pb-4 border-b border-slate-200">
              <div>
                <h1 className="text-2xl md:text-3xl font-black text-slate-900">Thanh toán đơn hàng</h1>
                <p className="text-xs text-slate-500 mt-1">Vui lòng kiểm tra địa chỉ giao nhận và khuyến mãi trước khi xác nhận đặt món.</p>
              </div>
              <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700 bg-emerald-50 px-3 py-1.5 rounded-lg border border-emerald-200">
                <ShieldCheckIcon className="w-4 h-4" />
                Giao hàng COD an toàn
              </div>
            </div>

            {errorMessage && (
              <div className="mb-6 p-4 bg-rose-50 border border-rose-200 rounded-xl text-rose-800 text-xs font-medium flex items-center gap-2">
                <ExclamationCircleIcon className="w-5 h-5 shrink-0 text-rose-600" />
                <span>{errorMessage}</span>
              </div>
            )}

            <div className="flex flex-col lg:flex-row gap-8 lg:gap-12">
            
              {/* Left Column: Delivery Info, COD Payment */}
              <div className="flex-1 flex flex-col gap-6">
                
                {/* Delivery Info Box */}
                <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                    <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                      <MapPinIcon className="w-5 h-5 text-[#002B5E]" />
                      Thông tin nhận hàng
                    </h2>
                    <span className="text-xs text-slate-500 font-medium">Tài khoản: <b>{user?.fullName || user?.name || 'Khách hàng'}</b></span>
                  </div>

                  {/* Saved addresses selector */}
                  {savedAddresses.length > 0 && (
                    <div className="space-y-2">
                      <label className="block text-xs font-bold text-slate-700">Chọn từ sổ địa chỉ đã lưu:</label>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {savedAddresses.map((addr) => (
                          <button
                            key={addr.id}
                            type="button"
                            onClick={() => {
                              setSelectedAddressId(addr.id);
                              coordsPinnedRef.current = Boolean(addr.latitude && addr.longitude);
                              parseAndFillAddress(addr.addressLine || '');
                              if (addr.latitude) setDeliveryLat(Number(addr.latitude));
                              if (addr.longitude) setDeliveryLng(Number(addr.longitude));
                            }}
                            className={`text-left p-3 rounded-xl border text-xs transition-all cursor-pointer ${
                              selectedAddressId === addr.id 
                                ? 'border-[#002B5E] bg-blue-50/50 text-[#002B5E] font-semibold' 
                                : 'border-slate-200 hover:border-slate-300 text-slate-700'
                            }`}
                          >
                            <span className="block font-bold">{addr.isDefault ? '⭐ Mặc định' : 'Địa chỉ đã lưu'}</span>
                            <span className="text-[11px] text-slate-500 line-clamp-2 mt-0.5">{addr.addressLine}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Họ tên người nhận *:</label>
                      <input 
                        type="text" 
                        placeholder="Họ và tên *" 
                        value={fullName}
                        onChange={e => setFullName(e.target.value)}
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs outline-none focus:border-[#002B5E] focus:bg-white transition-colors" 
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Số điện thoại nhận hàng *:</label>
                      <input 
                        type="tel" 
                        placeholder="Số điện thoại *" 
                        value={phone}
                        onChange={e => setPhone(e.target.value)}
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs outline-none focus:border-[#002B5E] focus:bg-white transition-colors" 
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Địa chỉ Email:</label>
                    <input 
                      type="email" 
                      placeholder="Email nhận thông báo đơn hàng" 
                      value={email}
                      onChange={e => setEmail(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs outline-none focus:border-[#002B5E] focus:bg-white transition-colors" 
                    />
                  </div>

                  {/* Province / District / Ward Dropdowns */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">Tỉnh / Thành phố:</label>
                      <div className="relative">
                        <select 
                          className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-xs outline-none focus:border-[#002B5E] appearance-none" 
                          value={selectedProv} 
                          onChange={e => setSelectedProv(e.target.value)}
                        >
                          <option value="">Chọn Tỉnh/Thành</option>
                          {provinces.map(p => <option key={p.code} value={p.code}>{p.name}</option>)}
                        </select>
                        <ChevronDownIcon className="w-4 h-4 absolute right-3 top-3 text-slate-400 pointer-events-none" />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">Quận / Huyện:</label>
                      <div className="relative">
                        <select 
                          disabled={!selectedProv} 
                          className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-xs outline-none focus:border-[#002B5E] appearance-none disabled:opacity-50" 
                          value={selectedDist} 
                          onChange={e => setSelectedDist(e.target.value)}
                        >
                          <option value="">Chọn Quận/Huyện</option>
                          {districts.map(d => <option key={d.code} value={d.code}>{d.name}</option>)}
                        </select>
                        <ChevronDownIcon className="w-4 h-4 absolute right-3 top-3 text-slate-400 pointer-events-none" />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">Phường / Xã:</label>
                      <div className="relative">
                        <select 
                          disabled={!selectedDist} 
                          className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-xs outline-none focus:border-[#002B5E] appearance-none disabled:opacity-50" 
                          value={selectedWard} 
                          onChange={e => setSelectedWard(e.target.value)}
                        >
                          <option value="">Chọn Phường/Xã</option>
                          {wards.map(w => <option key={w.code} value={w.code}>{w.name}</option>)}
                        </select>
                        <ChevronDownIcon className="w-4 h-4 absolute right-3 top-3 text-slate-400 pointer-events-none" />
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Địa chỉ chi tiết (Số nhà, tên đường, số phòng/tòa nhà) *:</label>
                    <div className="relative">
                      <input 
                        type="text" 
                        placeholder="VD: Căn hộ S5.02 Tầng 12, Tòa S5 Vinhomes Grand Park" 
                        value={streetAddress}
                        onChange={e => {
                          setStreetAddress(e.target.value);
                          // Địa chỉ gõ tay -> bỏ toạ độ cũ, sẽ tự định vị lại để báo đúng phí ship theo km
                          coordsPinnedRef.current = false;
                          setDeliveryLat(null);
                          setDeliveryLng(null);
                          setShowAutocomplete(true);
                        }}
                        onFocus={() => {
                          if (streetAddress.length >= 3) setShowAutocomplete(true);
                        }}
                        onBlur={() => setTimeout(() => setShowAutocomplete(false), 200)}
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs outline-none focus:border-[#002B5E] focus:bg-white transition-colors" 
                      />
                      
                      {/* Autocomplete Dropdown */}
                      {showAutocomplete && (isSearchingAddress || autocompleteResults.length > 0) && (
                        <div className="absolute z-50 w-full mt-1 bg-white border border-slate-200 rounded-xl shadow-lg max-h-60 overflow-y-auto">
                          {isSearchingAddress ? (
                            <div className="p-3 text-xs text-slate-500 text-center">Đang tìm địa chỉ...</div>
                          ) : (
                            autocompleteResults.map((res, idx) => (
                              <button
                                key={idx}
                                type="button"
                                className="w-full text-left p-3 hover:bg-slate-50 border-b border-slate-100 last:border-0 transition-colors"
                                onClick={() => {
                                  const displayStr = res.display || res.name;
                                  coordsPinnedRef.current = true;
                                  setStreetAddress(displayStr);
                                  setShowAutocomplete(false);
                                  
                                  // Fetch Place Details to get coordinates and location parts
                                  fetch(`https://maps.vietmap.vn/api/place/v3?apikey=809bdd000025b62b0e9710b82e28f65f6178ee698cdb1845&refid=${res.ref_id}`)
                                    .then(r => r.json())
                                    .then(place => {
                                      if (place.lat) setDeliveryLat(place.lat);
                                      if (place.lng) setDeliveryLng(place.lng);
                                      
                                      // Auto-map Province / District / Ward if possible
                                      if (place.city) {
                                        const norm = (s) => (s || '').toLowerCase().replace(/^(tỉnh|thành phố|quận|huyện|thị xã|phường|xã|thị trấn)\s+/g, '').trim();
                                        const p = provinces.find(x => norm(x.name) === norm(place.city) || norm(x.name).includes(norm(place.city)) || norm(place.city).includes(norm(x.name)));
                                        if (p) {
                                          setSelectedProv(p.code);
                                          fetchDistricts(p.code).then(dList => {
                                            setDistricts(dList);
                                            const d = dList.find(x => norm(x.name) === norm(place.district) || norm(x.name).includes(norm(place.district)) || norm(place.district).includes(norm(x.name)));
                                            if (d) {
                                              setSelectedDist(d.code);
                                              fetchWards(d.code).then(wList => {
                                                setWards(wList);
                                                const w = wList.find(x => norm(x.name) === norm(place.ward) || norm(x.name).includes(norm(place.ward)) || norm(place.ward).includes(norm(x.name)));
                                                if (w) setSelectedWard(w.code);
                                              });
                                            }
                                          });
                                        }
                                      }
                                    })
                                    .catch(console.error);
                                }}
                              >
                                <span className="block text-xs font-semibold text-slate-800">{res.name}</span>
                                <span className="block text-[10px] text-slate-500 truncate mt-0.5">{res.display}</span>
                              </button>
                            ))
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Ghi chú cho tài xế giao hàng:</label>
                    <textarea 
                      placeholder="VD: Giao trước sảnh lễ tân hoặc bấm chuông gọi trước khi tới..." 
                      rows="2" 
                      value={note}
                      onChange={e => setNote(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs outline-none focus:border-[#002B5E] focus:bg-white transition-colors"
                    />
                  </div>
                </div>

                {/* Phương thức thanh toán (COD hoặc VietQR SePay) */}
                <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                    <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                      <BanknotesIcon className="w-5 h-5 text-emerald-600" />
                      Phương thức thanh toán
                    </h2>
                    <span className={`text-[11px] px-2.5 py-0.5 rounded-full font-bold ${
                      paymentMethod === 'ONLINE' ? 'bg-blue-100 text-blue-800' : 'bg-emerald-100 text-emerald-800'
                    }`}>
                      {paymentMethod === 'ONLINE' ? '⚡ VietQR / SePay' : '💵 COD Tiền Mặt'}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {/* Option 1: SePay VietQR */}
                    <div 
                      onClick={() => setPaymentMethod('ONLINE')}
                      className={`p-4 rounded-xl border-2 transition-all cursor-pointer flex flex-col justify-between gap-3 ${
                        paymentMethod === 'ONLINE' 
                          ? 'border-blue-600 bg-blue-50/60 shadow-xs ring-1 ring-blue-500' 
                          : 'border-slate-200 hover:border-slate-300 bg-white hover:bg-slate-50/50'
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <div className={`w-10 h-10 rounded-xl flex items-center justify-center font-bold shrink-0 ${
                          paymentMethod === 'ONLINE' ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600'
                        }`}>
                          <QrCodeIcon className="w-6 h-6" />
                        </div>
                        <div>
                          <div className="flex items-center gap-1.5">
                            <p className="text-xs font-black text-slate-900 uppercase">Chuyển khoản VietQR</p>
                            <span className="text-[9px] bg-red-100 text-red-700 font-bold px-1.5 py-0.2 rounded">Tự động</span>
                          </div>
                          <p className="text-[11px] text-slate-500 mt-1 leading-snug">
                            Quét mã QR qua mọi App Ngân hàng (MB, VCB, BIDV...) hoặc Ví điện tử. Xác nhận tức thì!
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center justify-between text-[11px] pt-1 border-t border-blue-100/50">
                        <span className="text-blue-700 font-semibold">Tài khoản: MBBank</span>
                        <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center ${
                          paymentMethod === 'ONLINE' ? 'border-blue-600 bg-blue-600' : 'border-slate-300'
                        }`}>
                          {paymentMethod === 'ONLINE' && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                        </div>
                      </div>
                    </div>

                    {/* Option 2: COD */}
                    <div 
                      onClick={() => setPaymentMethod('COD')}
                      className={`p-4 rounded-xl border-2 transition-all cursor-pointer flex flex-col justify-between gap-3 ${
                        paymentMethod === 'COD' 
                          ? 'border-emerald-600 bg-emerald-50/60 shadow-xs ring-1 ring-emerald-500' 
                          : 'border-slate-200 hover:border-slate-300 bg-white hover:bg-slate-50/50'
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <div className={`w-10 h-10 rounded-xl flex items-center justify-center font-bold shrink-0 ${
                          paymentMethod === 'COD' ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-600'
                        }`}>
                          <BanknotesIcon className="w-6 h-6" />
                        </div>
                        <div>
                          <p className="text-xs font-black text-slate-900 uppercase">Thanh toán khi nhận (COD)</p>
                          <p className="text-[11px] text-slate-500 mt-1 leading-snug">
                            Thanh toán tiền mặt trực tiếp cho tài xế shipper khi nhận món ăn tận tay.
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center justify-between text-[11px] pt-1 border-t border-emerald-100/50">
                        <span className="text-emerald-700 font-semibold">Tiền mặt</span>
                        <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center ${
                          paymentMethod === 'COD' ? 'border-emerald-600 bg-emerald-600' : 'border-slate-300'
                        }`}>
                          {paymentMethod === 'COD' && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Right Column: Vouchers & Order Summary */}
              <div className="w-full lg:w-[480px] space-y-6">
                
                {/* Vouchers & Promotions Box with 2 Categories */}
                <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                    <div>
                      <h2 className="text-base font-black text-slate-900 flex items-center gap-2">
                        <TagIcon className="w-5 h-5 text-purple-600" />
                        Mã Khuyến Mãi & Giảm Giá
                      </h2>
                      <p className="text-[11px] text-slate-500 mt-0.5">Áp dụng đồng thời mã Quán và mã Sàn nếu đủ điều kiện</p>
                    </div>
                    {(selectedShopPromo || selectedPlatformPromo) && (
                      <button 
                        onClick={() => {
                          setSelectedShopPromos({});
                          setSelectedPlatformPromo(null);
                          setPromoMessage(null);
                        }} 
                        className="text-xs text-rose-600 hover:underline font-bold cursor-pointer"
                      >
                        Bỏ chọn tất cả
                      </button>
                    )}
                  </div>

                  {/* Voucher Input */}
                  <div className="flex gap-2">
                    <input
                      type="text"
                      placeholder="Nhập mã voucher (Quán hoặc Sàn)..."
                      value={customPromoCode}
                      onChange={e => setCustomPromoCode(e.target.value.toUpperCase())}
                      className="flex-1 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-xs font-mono font-bold uppercase outline-none focus:border-purple-600 focus:bg-white transition-colors"
                    />
                    <button
                      type="button"
                      onClick={handleApplyCustomCode}
                      className="px-4 py-2 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer"
                    >
                      Áp dụng
                    </button>
                  </div>

                  {/* Feedback Message */}
                  {promoMessage && (
                    <div className={`p-3 rounded-xl text-xs flex items-center gap-2 ${
                      promoMessage.type === 'success' 
                        ? 'bg-emerald-50 border border-emerald-200 text-emerald-800' 
                        : 'bg-rose-50 border border-rose-200 text-rose-800'
                    }`}>
                      {promoMessage.type === 'success' ? (
                        <CheckCircleIcon className="w-4 h-4 shrink-0 text-emerald-600" />
                      ) : (
                        <ExclamationCircleIcon className="w-4 h-4 shrink-0 text-rose-600" />
                      )}
                      <span>{promoMessage.text}</span>
                    </div>
                  )}

                  {/* Tab switchers */}
                  <div className="flex bg-slate-100 p-1 rounded-xl gap-1 text-xs font-bold">
                    <button
                      type="button"
                      onClick={() => setPromoTab('ALL')}
                      className={`flex-1 py-1.5 rounded-lg transition-all cursor-pointer text-center ${
                        promoTab === 'ALL' 
                          ? 'bg-white text-slate-900 shadow-2xs' 
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Tất cả ({shopPromotions.length + platformPromotions.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setPromoTab('SHOP')}
                      className={`flex-1 py-1.5 rounded-lg transition-all cursor-pointer text-center flex items-center justify-center gap-1 ${
                        promoTab === 'SHOP' 
                          ? 'bg-white text-orange-600 shadow-2xs' 
                          : 'text-slate-600 hover:text-orange-600'
                      }`}
                    >
                      <span>🏪 Quán</span>
                      <span className="text-[10px] bg-orange-100 text-orange-700 px-1.5 rounded-full">
                        {shopPromotions.length}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPromoTab('PLATFORM')}
                      className={`flex-1 py-1.5 rounded-lg transition-all cursor-pointer text-center flex items-center justify-center gap-1 ${
                        promoTab === 'PLATFORM' 
                          ? 'bg-white text-blue-600 shadow-2xs' 
                          : 'text-slate-600 hover:text-blue-600'
                      }`}
                    >
                      <span>🌐 Hệ Thống</span>
                      <span className="text-[10px] bg-blue-100 text-blue-700 px-1.5 rounded-full">
                        {platformPromotions.length}
                      </span>
                    </button>
                  </div>

                  {/* Vouchers Container */}
                  <div className="space-y-4 max-h-72 overflow-y-auto pr-1">
                    {loadingPromos ? (
                      <div className="py-8 text-center text-xs text-slate-400 italic">
                        Đang tải danh sách ưu đãi...
                      </div>
                    ) : (
                      <>
                        {/* CATEGORY 1: SHOP VOUCHERS */}
                        {(promoTab === 'ALL' || promoTab === 'SHOP') && (
                          <div className="space-y-2">
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-black text-orange-700 flex items-center gap-1.5 uppercase tracking-wide">
                                🏪 Khuyến Mãi Từ Quán ({shopPromotions.length})
                              </span>
                              {Object.values(selectedShopPromos).filter(Boolean).length > 0 && (
                                <span className="text-[11px] text-emerald-700 font-bold bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                                  Đã chọn: {Object.values(selectedShopPromos).filter(Boolean).map(p => p.code).join(', ')}
                                </span>
                              )}
                            </div>

                            {shopPromotions.length === 0 ? (
                              <p className="text-xs text-slate-400 italic bg-slate-50 p-3 rounded-xl border border-slate-100">
                                Quán hiện chưa phát hành voucher độc quyền.
                              </p>
                            ) : (
                              shopPromotions.map((promo) => {
                                const targetSId = promo.shopId || cartToOrder.shopId;
                                const isSelected = selectedShopPromos[targetSId]?.code === promo.code;
                                const targetSub = shopSubtotals[targetSId] || 0;
                                const isEligible = targetSub >= Number(promo.minOrderValue || 0);
                                const neededMore = Number(promo.minOrderValue || 0) - targetSub;

                                const discountLabel = promo.promoType === 'PERCENT'
                                  ? `Giảm ${promo.discountValue}%`
                                  : promo.promoType === 'FREE_DELIVERY'
                                  ? (Number(promo.discountValue) > 0 ? `Freeship tối đa ${Number(promo.discountValue).toLocaleString('vi-VN')}đ` : 'Freeship')
                                  : `Giảm ${Number(promo.discountValue).toLocaleString('vi-VN')}đ`;

                                return (
                                  <div
                                    key={promo.id || promo.code}
                                    onClick={() => isEligible && handleToggleShopVoucher(promo)}
                                    className={`p-3 rounded-xl border text-xs transition-all flex items-center justify-between gap-3 ${
                                      isSelected 
                                        ? 'border-orange-500 bg-orange-50/70 shadow-2xs ring-1 ring-orange-400' 
                                        : isEligible 
                                        ? 'border-amber-200 hover:border-orange-400 bg-white cursor-pointer hover:shadow-2xs' 
                                        : 'border-slate-100 bg-slate-50/60 opacity-60 cursor-not-allowed'
                                    }`}
                                  >
                                    <div className="space-y-1 min-w-0">
                                      <div className="flex items-center gap-2">
                                        <span className="font-mono font-black text-orange-700 bg-orange-100 px-2 py-0.5 rounded text-xs tracking-wider shrink-0 border border-orange-200">
                                          {promo.code}
                                        </span>
                                        {promo.shopName && (
                                          <span className="text-[10px] bg-slate-100 text-slate-700 font-bold px-1.5 py-0.5 rounded shrink-0">
                                            🏪 {promo.shopName}
                                          </span>
                                        )}
                                        <span className="text-[11px] font-bold text-slate-900 truncate">
                                          {discountLabel} {promo.maxDiscountAmount ? `(Tối đa ${Number(promo.maxDiscountAmount).toLocaleString('vi-VN')}đ)` : ''}
                                        </span>
                                      </div>
                                      <p className="text-[11px] text-slate-500">
                                        Đơn quán tối thiểu: <b>{Number(promo.minOrderValue || 0).toLocaleString('vi-VN')}đ</b>
                                        {!isEligible && neededMore > 0 ? (
                                          <span className="text-amber-700 font-semibold block text-[10px]">
                                            (Mua thêm {neededMore.toLocaleString('vi-VN')}đ từ quán này để dùng)
                                          </span>
                                        ) : (
                                          <span className="text-emerald-700 font-semibold ml-1 text-[10px]">
                                            (Đủ điều kiện quán)
                                          </span>
                                        )}
                                      </p>
                                    </div>

                                    <button
                                      type="button"
                                      disabled={!isEligible}
                                      className={`text-xs px-3 py-1.5 rounded-lg font-bold transition-all shrink-0 cursor-pointer ${
                                        isSelected 
                                          ? 'bg-orange-600 text-white shadow-xs' 
                                          : isEligible 
                                          ? 'bg-orange-50 text-orange-700 hover:bg-orange-100 border border-orange-200' 
                                          : 'bg-slate-200 text-slate-400'
                                      }`}
                                    >
                                      {isSelected ? 'Đang dùng' : 'Chọn'}
                                    </button>
                                  </div>
                                );
                              })
                            )}
                          </div>
                        )}

                        {/* CATEGORY 2: PLATFORM / SYSTEM VOUCHERS */}
                        {(promoTab === 'ALL' || promoTab === 'PLATFORM') && (
                          <div className="space-y-2 pt-2 border-t border-slate-100">
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-black text-blue-700 flex items-center gap-1.5 uppercase tracking-wide">
                                🌐 Khuyến Mãi Toàn Sàn / Hệ Thống ({platformPromotions.length})
                              </span>
                              {selectedPlatformPromo && (
                                <span className="text-[11px] text-emerald-700 font-bold bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                                  Đã chọn: {selectedPlatformPromo.code}
                                </span>
                              )}
                            </div>

                            {platformPromotions.length === 0 ? (
                              <p className="text-xs text-slate-400 italic bg-slate-50 p-3 rounded-xl border border-slate-100">
                                Không có mã khuyến mãi sàn nào khả dụng lúc này.
                              </p>
                            ) : (
                              platformPromotions.map((promo) => {
                                const isSelected = selectedPlatformPromo?.code === promo.code;
                                const isEligible = subtotal >= Number(promo.minOrderValue || 0);
                                const neededMore = Number(promo.minOrderValue || 0) - subtotal;

                                const discountLabel = promo.promoType === 'PERCENT'
                                  ? `Giảm ${promo.discountValue}%`
                                  : promo.promoType === 'FREE_DELIVERY'
                                  ? 'Freeship Toàn Sàn'
                                  : `Giảm ${Number(promo.discountValue).toLocaleString('vi-VN')}đ`;

                                return (
                                  <div
                                    key={promo.id || promo.code}
                                    onClick={() => isEligible && handleTogglePlatformVoucher(promo)}
                                    className={`p-3 rounded-xl border text-xs transition-all flex items-center justify-between gap-3 ${
                                      isSelected 
                                        ? 'border-blue-500 bg-blue-50/70 shadow-2xs ring-1 ring-blue-400' 
                                        : isEligible 
                                        ? 'border-blue-200 hover:border-blue-400 bg-white cursor-pointer hover:shadow-2xs' 
                                        : 'border-slate-100 bg-slate-50/60 opacity-60 cursor-not-allowed'
                                    }`}
                                  >
                                    <div className="space-y-1 min-w-0">
                                      <div className="flex items-center gap-2">
                                        <span className="font-mono font-black text-blue-700 bg-blue-100 px-2 py-0.5 rounded text-xs tracking-wider shrink-0 border border-blue-200">
                                          {promo.code}
                                        </span>
                                        <span className="text-[11px] font-bold text-slate-900 truncate">
                                          {discountLabel} {promo.maxDiscountAmount ? `(Tối đa ${Number(promo.maxDiscountAmount).toLocaleString('vi-VN')}đ)` : ''}
                                        </span>
                                      </div>
                                      <p className="text-[11px] text-slate-500">
                                        Đơn tối thiểu: <b>{Number(promo.minOrderValue || 0).toLocaleString('vi-VN')}đ</b>
                                        {!isEligible && neededMore > 0 && (
                                          <span className="text-amber-700 font-semibold block text-[10px]">
                                            (Mua thêm {neededMore.toLocaleString('vi-VN')}đ để dùng)
                                          </span>
                                        )}
                                      </p>
                                    </div>

                                    <button
                                      type="button"
                                      disabled={!isEligible}
                                      className={`text-xs px-3 py-1.5 rounded-lg font-bold transition-all shrink-0 cursor-pointer ${
                                        isSelected 
                                          ? 'bg-blue-600 text-white shadow-xs' 
                                          : isEligible 
                                          ? 'bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200' 
                                          : 'bg-slate-200 text-slate-400'
                                      }`}
                                    >
                                      {isSelected ? 'Đang dùng' : 'Chọn'}
                                    </button>
                                  </div>
                                );
                              })
                            )}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>

                {/* Order Summary Box */}
                <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                    <h2 className="text-base font-bold text-slate-900">Chi tiết giỏ hàng ({totalItems} món)</h2>
                    <span className="text-xs font-semibold text-slate-500">{cartToOrder.shopName || 'Gian hàng'}</span>
                  </div>
                  
                  {/* Cart items list */}
                  <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto pr-1">
                    {cartToOrder.items?.map(item => (
                      <div key={item.id} className="py-2.5 flex gap-3 text-xs items-start">
                        <div className="relative w-12 h-12 shrink-0 bg-slate-100 rounded-lg overflow-hidden border border-slate-200">
                          <img 
                            src={item.imageUrl || '/hc-assets/1_1.jpg'} 
                            alt={item.itemName}
                            className="w-full h-full object-cover" 
                            onError={e => e.currentTarget.src = '/hc-assets/1_1.jpg'} 
                          />
                          <span className="absolute bottom-0 right-0 bg-[#002B5E] text-white text-[10px] px-1 font-bold rounded-tl">
                            x{item.quantity}
                          </span>
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex justify-between items-start gap-2">
                            <span className="font-bold text-slate-800 truncate">{item.itemName}</span>
                            <span className="font-bold text-slate-900 shrink-0">{Number(item.totalPrice).toLocaleString('vi-VN')} đ</span>
                          </div>
                          {item.selectedOptions?.length > 0 && (
                            <p className="text-[11px] text-slate-500 line-clamp-1 mt-0.5">
                              {item.selectedOptions.map(o => `${o.group}: ${o.option}`).join(' · ')}
                            </p>
                          )}
                          {item.itemNote && (
                            <p className="text-[10px] text-amber-700 italic">Ghi chú: {item.itemNote}</p>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                  
                  {/* Calculations */}
                  <div className="border-t border-slate-100 pt-3 space-y-2 text-xs text-slate-600">
                    <div className="flex justify-between items-center">
                      <span>Tạm tính tiền món:</span>
                      <span className="font-semibold text-slate-900">{subtotal.toLocaleString('vi-VN')} đ</span>
                    </div>

                    <div className="flex justify-between items-center">
                      <span>
                        Phí giao hàng
                        {feeQuote?.distanceKm != null && (
                          <span className="text-slate-400 font-normal"> ({Number(feeQuote.distanceKm).toLocaleString('vi-VN')} km)</span>
                        )}:
                      </span>
                      <span className="font-semibold text-slate-900">
                        {feeLoading ? 'Đang tính…' : `${deliveryFee.toLocaleString('vi-VN')} đ`}
                      </span>
                    </div>
                    {feeQuote?.breakdown?.length > 0 && (
                      <div className="text-[11px] text-slate-400 -mt-1 leading-relaxed">
                        {feeQuote.breakdown.join(' · ')}
                        {feeQuote.distanceKm == null && ' · Chọn địa chỉ giao để tính phí theo km'}
                      </div>
                    )}
                    {feeQuote?.outOfRange && (
                      <div className="text-xs font-semibold text-red-600">
                        ⚠ Địa chỉ cách quán {feeQuote.distanceKm} km, vượt phạm vi giao tối đa {Number(feeQuote.maxDistanceKm)} km.
                      </div>
                    )}

                    {/* Shop Discount Breakdown */}
                    {shopDiscount > 0 && (
                      <div className="flex justify-between items-center text-orange-600 font-semibold">
                        <span className="flex items-center gap-1">
                          <SparklesIcon className="w-4 h-4" />
                          Giảm giá Quán ({Object.values(selectedShopPromos).filter(Boolean).map(p => p.code).join(', ')}):
                        </span>
                        <span>- {shopDiscount.toLocaleString('vi-VN')} đ</span>
                      </div>
                    )}

                    {/* Platform Discount Breakdown */}
                    {platformDiscount > 0 && (
                      <div className="flex justify-between items-center text-purple-700 font-semibold">
                        <span className="flex items-center gap-1">
                          <SparklesIcon className="w-4 h-4" />
                          Giảm giá Hệ Thống ({selectedPlatformPromo?.code}):
                        </span>
                        <span>- {platformDiscount.toLocaleString('vi-VN')} đ</span>
                      </div>
                    )}

                    {/* Total Savings */}
                    {totalDiscount > 0 && (
                      <div className="bg-emerald-50 border border-emerald-100 rounded-lg px-2.5 py-1.5 flex justify-between items-center text-[11px] text-emerald-800 font-bold">
                        <span>Tiết kiệm được:</span>
                        <span>- {totalDiscount.toLocaleString('vi-VN')} đ</span>
                      </div>
                    )}

                    <div className="border-t border-slate-200 pt-3 flex justify-between items-end">
                      <div>
                        <span className="block font-bold text-slate-900 text-sm">
                          {paymentMethod === 'ONLINE' ? 'Tổng thanh toán (VietQR):' : 'Tổng thanh toán (COD):'}
                        </span>
                        <span className="text-[10px] text-slate-400">Đã bao gồm thuế và các phí liên quan</span>
                      </div>
                      <span className="text-2xl font-black text-red-600 leading-none">
                        {totalAmount.toLocaleString('vi-VN')} đ
                      </span>
                    </div>
                  </div>

                  {/* Submit Order Button */}
                  <button 
                    onClick={handlePlaceOrder}
                    disabled={isPlacingOrder || totalItems === 0}
                    className={`w-full py-3.5 text-white rounded-xl font-bold tracking-wide flex items-center justify-center gap-2 transition-all shadow-md disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer text-sm uppercase ${
                      paymentMethod === 'ONLINE' 
                        ? 'bg-blue-600 hover:bg-blue-700 shadow-blue-500/20' 
                        : 'bg-[#002B5E] hover:bg-[#001D40]'
                    }`}
                  >
                    {isPlacingOrder ? (
                      <div className="flex items-center gap-2">
                        <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                        ĐANG XỬ LÝ ĐẶT HÀNG...
                      </div>
                    ) : (
                      paymentMethod === 'ONLINE' ? '⚡ XÁC NHẬN ĐẶT HÀNG & QUÉT MÃ QR' : '💵 XÁC NHẬN ĐẶT HÀNG (COD)'
                    )}
                  </button>
                  
                  <div className="flex items-center justify-center gap-1.5 text-[11px] text-slate-400">
                    <ShieldCheckIcon className="w-4 h-4 text-emerald-600" />
                    <span>Chống trùng đơn: Khóa phiên {idempotencyKey.slice(-6)}</span>
                  </div>
                </div>

              </div>

            </div>
          </>
        )}
      </div>
    </div>
  );
}

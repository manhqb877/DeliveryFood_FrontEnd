'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';
import { authService } from '@/lib/authService';
import { CheckCircleIcon, ExclamationCircleIcon } from '@heroicons/react/24/solid';

const GOOGLE_CLIENT_ID =
  process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ||
  '709730114912-2e5aa05i1ba125jq505bgg43sgs6d3ai.apps.googleusercontent.com';

function loadGoogleScript() {
  if (typeof window === 'undefined') return Promise.reject(new Error('no window'));
  if (window.google?.accounts?.id) return Promise.resolve();
  if (window.__gsiLoading) return window.__gsiLoading;
  window.__gsiLoading = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.defer = true;
    s.onload = () => resolve();
    s.onerror = () => {
      window.__gsiLoading = null;
      reject(new Error('Không tải được Google Sign-In'));
    };
    document.head.appendChild(s);
  });
  return window.__gsiLoading;
}

export default function LoginPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { login, loginWithGoogle, register, isAuthenticated, user, logout } = useAuth();
  const { t } = useLanguage();

  const [isLoginView, setIsLoginView] = useState(true);
  const [showForgotView, setShowForgotView] = useState(false);

  // Form states
  const [loginPhone, setLoginPhone] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  const [regFullName, setRegFullName] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regOtp, setRegOtp] = useState('');
  const [regStep, setRegStep] = useState(1); // 1: Info, 2: OTP, 3: Password
  const regRole = 'CUSTOMER';

  // Forgot password states
  const [forgotStep, setForgotStep] = useState(1); // 1 = Enter Email, 2 = Enter OTP & New Password
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotOtp, setForgotOtp] = useState('');
  const [forgotNewPassword, setForgotNewPassword] = useState('');

  // UI status
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const [isMounted, setIsMounted] = useState(false);
  useEffect(() => {
    setIsMounted(true);
  }, []);

  // Tự động chuyển trang ngay lập tức nếu đã đăng nhập
  useEffect(() => {
    if (isAuthenticated) {
      const redirectUrl = searchParams.get('redirect') || '/order';
      router.replace(redirectUrl);
    }
  }, [isAuthenticated, searchParams, router]);

  // Xóa thông báo lỗi khi đổi view
  const switchView = (toLogin) => {
    setIsLoginView(toLogin);
    setShowForgotView(false);
    setErrorMsg('');
    setSuccessMsg('');
    setRegStep(1);
    setRegOtp('');
    setForgotStep(1);
    setForgotEmail('');
    setForgotOtp('');
    setForgotNewPassword('');
  };

  // Xử lý Submit Đăng nhập
  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    if (!loginPhone.trim()) {
      setErrorMsg('Vui lòng nhập số điện thoại');
      return;
    }
    if (!loginPassword) {
      setErrorMsg('Vui lòng nhập mật khẩu');
      return;
    }

    setIsSubmitting(true);
    try {
      await login({
        phone: loginPhone.trim(),
        password: loginPassword,
      });

      const redirectUrl = searchParams.get('redirect') || '/order';
      router.replace(redirectUrl);
    } catch (err) {
      setErrorMsg(err.message || 'Số điện thoại hoặc mật khẩu không chính xác');
      setIsSubmitting(false);
    }
  };

  // Đăng nhập Google (Google Identity Services -> ID token -> /auth/google)
  const googleBtnRef = useRef(null);
  const handleGoogleCredential = useCallback(
    async (response) => {
      setErrorMsg('');
      setSuccessMsg('');
      if (!response?.credential) {
        setErrorMsg('Đăng nhập Google bị hủy hoặc thất bại');
        return;
      }
      setIsSubmitting(true);
      try {
        await loginWithGoogle(response.credential);
        const redirectUrl = searchParams.get('redirect') || '/order';
        router.replace(redirectUrl);
      } catch (err) {
        setErrorMsg(err.message || 'Đăng nhập Google thất bại');
        setIsSubmitting(false);
      }
    },
    [loginWithGoogle, searchParams, router]
  );
  const googleCallbackRef = useRef(handleGoogleCredential);
  useEffect(() => {
    googleCallbackRef.current = handleGoogleCredential;
  }, [handleGoogleCredential]);

  useEffect(() => {
    if (!isMounted || !isLoginView || showForgotView) return;
    let cancelled = false;
    loadGoogleScript()
      .then(() => {
        if (cancelled || !googleBtnRef.current) return;
        window.google.accounts.id.initialize({
          client_id: GOOGLE_CLIENT_ID,
          callback: (resp) => googleCallbackRef.current(resp),
          ux_mode: 'popup',
        });
        googleBtnRef.current.innerHTML = '';
        window.google.accounts.id.renderButton(googleBtnRef.current, {
          type: 'standard',
          theme: 'outline',
          size: 'large',
          text: 'signin_with',
          shape: 'rectangular',
          width: 280,
          locale: 'vi',
        });
      })
      .catch((e) => {
        if (!cancelled) setErrorMsg(e.message || 'Không tải được Google Sign-In');
      });
    return () => {
      cancelled = true;
    };
  }, [isMounted, isLoginView, showForgotView]);

  // Xử lý gửi OTP Đăng ký
  const handleRegisterSendOtp = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    if (!regPhone.trim()) {
      setErrorMsg('Vui lòng nhập số điện thoại (10 chữ số)');
      return;
    }
    const phoneClean = regPhone.trim();
    if (!/^(0|\+84)[0-9]{9}$/.test(phoneClean)) {
      setErrorMsg('Số điện thoại không hợp lệ (phải gồm 10 số, bắt đầu bằng 0)');
      return;
    }
    if (!regFullName.trim()) {
      setErrorMsg('Vui lòng nhập họ và tên');
      return;
    }
    if (!regEmail.trim()) {
      setErrorMsg('Vui lòng nhập Email để nhận mã xác nhận');
      return;
    }

    setIsSubmitting(true);
    try {
      await authService.sendRegisterOtp({ email: regEmail.trim() });
      setRegStep(2);
      setSuccessMsg('Mã OTP đã được gửi đến email của bạn.');
    } catch (err) {
      setErrorMsg(err.message || 'Không thể gửi mã OTP. Email hoặc SĐT có thể đã tồn tại.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Xác nhận OTP đăng ký
  const handleRegisterVerifyOtp = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    if (!regOtp.trim()) {
      setErrorMsg('Vui lòng nhập mã OTP');
      return;
    }

    setIsSubmitting(true);
    try {
      await authService.verifyRegisterOtp({ email: regEmail.trim(), otp: regOtp.trim() });
      setRegStep(3);
      setSuccessMsg('Mã OTP hợp lệ. Vui lòng tạo mật khẩu cho tài khoản.');
    } catch (err) {
      setErrorMsg(err.message || 'Mã OTP không hợp lệ hoặc đã hết hạn.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Xử lý Submit Đăng ký
  const handleRegisterSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    if (!regPassword || regPassword.length < 6) {
      setErrorMsg('Mật khẩu phải có tối thiểu 6 ký tự');
      return;
    }

    setIsSubmitting(true);
    try {
      const phoneClean = regPhone.trim();
      await register({
        phone: phoneClean,
        email: regEmail.trim(),
        otp: regOtp.trim(),
        fullName: regFullName.trim(),
        password: regPassword,
        role: regRole,
      });

      setSuccessMsg('Đăng ký tài khoản thành công! Đang tự động đăng nhập...');

      // Tự động đăng nhập luôn sau khi đăng ký
      try {
        await login({ phone: phoneClean, password: regPassword });
        setTimeout(() => {
          const redirectUrl = searchParams.get('redirect') || '/order';
          router.push(redirectUrl);
        }, 1000);
      } catch {
        // Nếu tự động login lỗi, chuyển sang tab login cho user tự nhập
        setTimeout(() => {
          setLoginPhone(phoneClean);
          switchView(true);
        }, 1500);
      }
    } catch (err) {
      setErrorMsg(err.message || 'Đăng ký thất bại. Mã OTP không hợp lệ hoặc đã hết hạn.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Xử lý gửi OTP Quên mật khẩu
  const handleForgotSendOtp = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    if (!forgotEmail.trim()) {
      setErrorMsg('Vui lòng nhập Email để nhận mã OTP');
      return;
    }

    setIsSubmitting(true);
    try {
      await authService.sendForgotPasswordOtp({ email: forgotEmail });
      setForgotStep(2);
      setSuccessMsg('Mã OTP đã được gửi đến email của bạn. Vui lòng kiểm tra hộp thư.');
    } catch (err) {
      setErrorMsg(err.message || 'Không thể gửi mã OTP. Vui lòng kiểm tra lại Email.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Xác nhận OTP khôi phục mật khẩu
  const handleForgotVerifyOtp = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    if (!forgotOtp.trim()) {
      setErrorMsg('Vui lòng nhập mã OTP');
      return;
    }

    setIsSubmitting(true);
    try {
      await authService.verifyForgotPasswordOtp({ email: forgotEmail, otp: forgotOtp });
      setForgotStep(3);
      setSuccessMsg('Mã OTP hợp lệ. Vui lòng nhập mật khẩu mới.');
    } catch (err) {
      setErrorMsg(err.message || 'Mã OTP không hợp lệ hoặc đã hết hạn.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Xử lý Đặt lại mật khẩu
  const handleForgotResetPassword = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    if (!forgotNewPassword || forgotNewPassword.length < 6) {
      setErrorMsg('Mật khẩu mới phải có tối thiểu 6 ký tự');
      return;
    }

    setIsSubmitting(true);
    try {
      await authService.resetPassword({
        email: forgotEmail,
        otp: forgotOtp,
        newPassword: forgotNewPassword
      });
      setSuccessMsg('Đặt lại mật khẩu thành công! Vui lòng đăng nhập.');
      setTimeout(() => {
        setLoginPhone(forgotEmail);
        switchView(true);
      }, 2000);
    } catch (err) {
      setErrorMsg(err.message || 'Lỗi khi đặt lại mật khẩu.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col w-full bg-white min-h-screen">
      {/* Breadcrumb */}
      <div className="bg-[#f5f5f5] py-2 px-4 text-[13px] text-gray-500 w-full">
        <div className="mx-auto max-w-[1380px] px-4 md:px-6">
          <Link href="/" className="hover:text-[var(--color-primary-dark)]">Trang chủ</Link>
          <span className="mx-1">/</span>
          <span className="text-gray-900">
            {showForgotView ? 'Khôi phục mật khẩu' : isLoginView ? 'Đăng nhập tài khoản' : 'Đăng ký tài khoản'}
          </span>
        </div>
      </div>

      {/* Main Container */}
      <div className="flex-1 mx-auto w-full max-w-[520px] px-4 md:px-6 py-10">
        <h1 className="text-center text-[22px] font-medium uppercase text-[#333] mb-1">
          {showForgotView ? t('auth_forgot_title', 'KHÔI PHỤC MẬT KHẨU') : isLoginView ? t('auth_login_title', 'ĐĂNG NHẬP TÀI KHOẢN') : t('auth_register_title', 'ĐĂNG KÝ TÀI KHOẢN')}
        </h1>

        <div className="text-center text-[13px] text-gray-600 mb-6">
          {showForgotView ? (
            <span>Quay lại <button type="button" onClick={() => switchView(true)} className="text-[#337ab7] hover:underline font-bold">{t('auth_btn_login', 'đăng nhập')}</button></span>
          ) : isLoginView ? (
            <span>{t('auth_no_account', 'Bạn chưa có tài khoản ?')} <button type="button" onClick={() => switchView(false)} className="text-[#333] font-bold border-b border-[#333] hover:text-[var(--color-primary-dark)]">{t('auth_register_here', 'Đăng ký tại đây')}</button></span>
          ) : (
            <span>{t('auth_have_account', 'Đã có tài khoản?')} <button type="button" onClick={() => switchView(true)} className="text-[#333] font-bold border-b border-[#333] hover:text-[var(--color-primary-dark)]">{t('auth_login_here', 'Đăng nhập tại đây')}</button></span>
          )}
        </div>

        {/* Thông báo lỗi */}
        {errorMsg && (
          <div className="mb-5 flex items-center gap-2 p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-[13px]">
            <ExclamationCircleIcon className="w-5 h-5 flex-shrink-0 text-red-500" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Thông báo thành công */}
        {successMsg && (
          <div className="mb-5 flex items-center gap-2 p-3 bg-green-50 border border-green-200 rounded-lg text-green-700 text-[13px]">
            <CheckCircleIcon className="w-5 h-5 flex-shrink-0 text-green-500" />
            <span>{successMsg}</span>
          </div>
        )}

        {showForgotView ? (
          /* Quên mật khẩu form */
          forgotStep === 1 ? (
            <form className="max-w-[450px] mx-auto" onSubmit={handleForgotSendOtp}>
              <div className="mb-4">
                <label className="block text-[13px] font-bold text-[#333] mb-1">
                  Email đã đăng ký <span className="text-yellow-500">*</span>
                </label>
                <input
                  type="email"
                  value={forgotEmail}
                  onChange={(e) => setForgotEmail(e.target.value)}
                  placeholder="VD: user@example.com"
                  required
                  disabled={isSubmitting}
                  className="w-full border border-gray-200 rounded-[4px] px-4 py-2.5 text-[13px] outline-none focus:border-[var(--color-primary-dark)] focus:ring-1 focus:ring-[var(--color-primary-dark)] transition-all"
                />
              </div>
              <button
                type="submit"
                disabled={isSubmitting}
                className={`w-full rounded-[20px] bg-[#d7ccc8] py-2.5 font-medium text-[#795548] transition-all hover:bg-[#c2b5b0] mt-4 flex items-center justify-center gap-2 ${
                  isSubmitting ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
                }`}
              >
                {isSubmitting ? 'Đang gửi mã...' : 'Nhận mã OTP qua Email'}
              </button>
            </form>
          ) : forgotStep === 2 ? (
            <form className="max-w-[450px] mx-auto" onSubmit={handleForgotVerifyOtp}>
              <div className="mb-4">
                <label className="block text-[13px] font-bold text-[#333] mb-1">
                  Mã OTP (gửi qua {forgotEmail}) <span className="text-yellow-500">*</span>
                </label>
                <input
                  type="text"
                  value={forgotOtp}
                  onChange={(e) => setForgotOtp(e.target.value)}
                  placeholder="Nhập mã 6 số"
                  required
                  maxLength={6}
                  disabled={isSubmitting}
                  className="w-full border border-gray-200 rounded-[4px] px-4 py-2.5 text-[13px] outline-none focus:border-[var(--color-primary-dark)] focus:ring-1 focus:ring-[var(--color-primary-dark)] transition-all"
                />
                <div className="text-right mt-1 text-[12px]">
                  <button type="button" onClick={handleForgotSendOtp} disabled={isSubmitting} className="text-[#337ab7] hover:underline cursor-pointer">
                    Gửi lại mã OTP
                  </button>
                </div>
              </div>
              <div className="flex gap-3 mt-4">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => setForgotStep(1)}
                  className="w-1/3 rounded-[20px] bg-gray-200 py-2.5 font-medium text-gray-700 transition-all hover:bg-gray-300 cursor-pointer"
                >
                  Quay lại
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className={`w-2/3 rounded-[20px] bg-[var(--color-primary)] py-2.5 font-bold text-black transition-all hover:bg-[var(--color-primary-dark)] shadow-sm flex items-center justify-center gap-2 ${
                    isSubmitting ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
                  }`}
                >
                  {isSubmitting ? 'Đang xử lý...' : 'Tiếp tục'}
                </button>
              </div>
            </form>
          ) : (
            <form className="max-w-[450px] mx-auto" onSubmit={handleForgotResetPassword}>
              <div className="mb-4">
                <label className="block text-[13px] font-bold text-[#333] mb-1">
                  Mật khẩu mới <span className="text-yellow-500">*</span>
                </label>
                <input
                  type="password"
                  value={forgotNewPassword}
                  onChange={(e) => setForgotNewPassword(e.target.value)}
                  placeholder="Tối thiểu 6 ký tự"
                  required
                  disabled={isSubmitting}
                  className="w-full border border-gray-200 rounded-[4px] px-4 py-2.5 text-[13px] outline-none focus:border-[var(--color-primary-dark)] focus:ring-1 focus:ring-[var(--color-primary-dark)] transition-all"
                />
              </div>
              <div className="flex gap-3 mt-4">
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className={`w-full rounded-[20px] bg-[var(--color-primary)] py-2.5 font-bold text-black transition-all hover:bg-[var(--color-primary-dark)] shadow-sm flex items-center justify-center gap-2 ${
                    isSubmitting ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
                  }`}
                >
                  {isSubmitting ? 'Đang xử lý...' : 'Xác nhận đổi mật khẩu'}
                </button>
              </div>
            </form>
          )
        ) : isLoginView ? (
          /* ĐĂNG NHẬP FORM */
          <form className="max-w-[450px] mx-auto" onSubmit={handleLoginSubmit}>
            <div className="mb-4">
              <label className="block text-[13px] font-bold text-[#333] mb-1">
                {t('auth_phone_or_email', 'SĐT hoặc Email')} <span className="text-yellow-500">*</span>
              </label>
              <input
                type="text"
                value={loginPhone}
                onChange={(e) => setLoginPhone(e.target.value)}
                placeholder={t('auth_phone_placeholder', 'Nhập SĐT hoặc Email')}
                required
                disabled={isSubmitting}
                className="w-full border border-gray-200 rounded-[4px] px-4 py-2.5 text-[13px] outline-none focus:border-[var(--color-primary-dark)] focus:ring-1 focus:ring-[var(--color-primary-dark)] transition-all"
              />
            </div>

            <div className="mb-2">
              <label className="block text-[13px] font-bold text-[#333] mb-1">
                {t('auth_password', 'Mật khẩu')} <span className="text-yellow-500">*</span>
              </label>
              <input
                type="password"
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                placeholder={t('auth_password_placeholder', 'Nhập mật khẩu')}
                required
                disabled={isSubmitting}
                className="w-full border border-gray-200 rounded-[4px] px-4 py-2.5 text-[13px] outline-none focus:border-[var(--color-primary-dark)] focus:ring-1 focus:ring-[var(--color-primary-dark)] transition-all"
              />
            </div>

            <div className="text-left mb-6 text-[13px]">
              <span className="text-gray-500">{t('auth_forgot_password', 'Quên mật khẩu?')} {t('auth_click_here', 'Nhấn vào')} </span>
              <button
                type="button"
                onClick={() => setShowForgotView(true)}
                className="text-[#337ab7] hover:underline cursor-pointer"
              >
                {t('auth_click_here', 'đây')}
              </button>
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className={`w-full rounded-[20px] bg-[var(--color-primary)] py-2.5 text-[14px] font-bold text-black transition-all hover:bg-[var(--color-primary-dark)] shadow-sm cursor-pointer flex items-center justify-center gap-2 ${
                isSubmitting ? 'opacity-60 cursor-not-allowed' : ''
              }`}
            >
              {isSubmitting ? (
                <>
                  <span className="w-4 h-4 border-2 border-black border-t-transparent rounded-full animate-spin"></span>
                  <span>Đang đăng nhập...</span>
                </>
              ) : (
                t('auth_btn_login', 'Đăng nhập')
              )}
            </button>

            {/* Social Logins */}
            <div className="mt-8">
              <div className="flex items-center justify-center gap-4 mb-6">
                <div className="h-px bg-gray-300 w-12"></div>
                <span className="text-[13px] text-[#333]">Hoặc đăng nhập bằng</span>
                <div className="h-px bg-gray-300 w-12"></div>
              </div>

              <div className="flex justify-center">
                <div ref={googleBtnRef} className="min-h-[44px] flex justify-center" />
              </div>
            </div>
          </form>
        ) : (
          /* ĐĂNG KÝ FORM */
          regStep === 1 ? (
          <form className="max-w-[450px] mx-auto" onSubmit={handleRegisterSendOtp}>
            <div className="mb-4">
              <label className="block text-[13px] font-bold text-[#333] mb-1">
                Họ và tên <span className="text-yellow-500">*</span>
              </label>
              <input
                type="text"
                value={regFullName}
                onChange={(e) => setRegFullName(e.target.value)}
                placeholder="VD: Nguyễn Văn A"
                required
                disabled={isSubmitting}
                className="w-full border border-gray-200 rounded-[4px] px-4 py-2.5 text-[13px] outline-none focus:border-[var(--color-primary-dark)] focus:ring-1 focus:ring-[var(--color-primary-dark)] transition-all"
              />
            </div>

            <div className="mb-4">
              <label className="block text-[13px] font-bold text-[#333] mb-1">
                Số điện thoại <span className="text-yellow-500">*</span>
              </label>
              <input
                type="tel"
                value={regPhone}
                onChange={(e) => setRegPhone(e.target.value)}
                placeholder="0912345678"
                required
                disabled={isSubmitting}
                className="w-full border border-gray-200 rounded-[4px] px-4 py-2.5 text-[13px] outline-none focus:border-[var(--color-primary-dark)] focus:ring-1 focus:ring-[var(--color-primary-dark)] transition-all"
              />
            </div>

            <div className="mb-4">
              <label className="block text-[13px] font-bold text-[#333] mb-1">
                Email <span className="text-yellow-500">*</span>
              </label>
              <input
                type="email"
                value={regEmail}
                onChange={(e) => setRegEmail(e.target.value)}
                placeholder="VD: user@example.com"
                required
                disabled={isSubmitting}
                className="w-full border border-gray-200 rounded-[4px] px-4 py-2.5 text-[13px] outline-none focus:border-[var(--color-primary-dark)] focus:ring-1 focus:ring-[var(--color-primary-dark)] transition-all"
              />
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className={`w-full rounded-[20px] bg-[var(--color-primary)] py-2.5 text-[14px] font-bold text-black transition-all hover:bg-[var(--color-primary-dark)] shadow-sm cursor-pointer flex items-center justify-center gap-2 ${
                isSubmitting ? 'opacity-60 cursor-not-allowed' : ''
              }`}
            >
              {isSubmitting ? (
                <>
                  <span className="w-4 h-4 border-2 border-black border-t-transparent rounded-full animate-spin"></span>
                  <span>Đang xử lý...</span>
                </>
              ) : (
                'Tiếp tục'
              )}
            </button>
          </form>
          ) : regStep === 2 ? (
            <form className="max-w-[450px] mx-auto" onSubmit={handleRegisterVerifyOtp}>
              <div className="mb-4">
                <label className="block text-[13px] font-bold text-[#333] mb-1">
                  Mã OTP (gửi qua {regEmail}) <span className="text-yellow-500">*</span>
                </label>
                <input
                  type="text"
                  value={regOtp}
                  onChange={(e) => setRegOtp(e.target.value)}
                  placeholder="Nhập mã 6 số"
                  required
                  maxLength={6}
                  disabled={isSubmitting}
                  className="w-full border border-gray-200 rounded-[4px] px-4 py-2.5 text-[13px] outline-none focus:border-[var(--color-primary-dark)] focus:ring-1 focus:ring-[var(--color-primary-dark)] transition-all"
                />
                <div className="text-right mt-1 text-[12px]">
                  <button type="button" onClick={handleRegisterSendOtp} disabled={isSubmitting} className="text-[#337ab7] hover:underline cursor-pointer">
                    Gửi lại mã OTP
                  </button>
                </div>
              </div>
              
              <div className="flex gap-3 mt-4">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => setRegStep(1)}
                  className="w-1/3 rounded-[20px] bg-gray-200 py-2.5 font-medium text-gray-700 transition-all hover:bg-gray-300 cursor-pointer"
                >
                  Quay lại
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className={`w-2/3 rounded-[20px] bg-[var(--color-primary)] py-2.5 font-bold text-black transition-all hover:bg-[var(--color-primary-dark)] shadow-sm flex items-center justify-center gap-2 ${
                    isSubmitting ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
                  }`}
                >
                  {isSubmitting ? 'Đang xử lý...' : 'Tiếp tục'}
                </button>
              </div>
            </form>
          ) : (
            <form className="max-w-[450px] mx-auto" onSubmit={handleRegisterSubmit}>
              <div className="mb-4">
                <label className="block text-[13px] font-bold text-[#333] mb-1">
                  Tạo mật khẩu cho tài khoản <span className="text-yellow-500">*</span>
                </label>
                <input
                  type="password"
                  value={regPassword}
                  onChange={(e) => setRegPassword(e.target.value)}
                  placeholder="Tối thiểu 6 ký tự"
                  required
                  disabled={isSubmitting}
                  className="w-full border border-gray-200 rounded-[4px] px-4 py-2.5 text-[13px] outline-none focus:border-[var(--color-primary-dark)] focus:ring-1 focus:ring-[var(--color-primary-dark)] transition-all"
                />
              </div>
              
              <div className="flex gap-3 mt-4">
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className={`w-full rounded-[20px] bg-[var(--color-primary)] py-2.5 font-bold text-black transition-all hover:bg-[var(--color-primary-dark)] shadow-sm flex items-center justify-center gap-2 ${
                    isSubmitting ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
                  }`}
                >
                  {isSubmitting ? 'Đang đăng ký...' : 'Tạo tài khoản'}
                </button>
              </div>
            </form>
          )
        )}
      </div>
    </div>
  );
}

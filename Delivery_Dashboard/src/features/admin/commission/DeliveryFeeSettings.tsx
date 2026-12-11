import { useEffect, useMemo, useState } from "react";
import { Bike, Calculator, RefreshCw, Save, Trash2, Truck, Users } from "lucide-react";
import { dbService, GATEWAY_URL } from "@/api/client";

const API = `${GATEWAY_URL}/api/v1/orders/delivery-fee`;

type FeeConfig = {
  baseFee: number;
  baseKm: number;
  perKmTier1: number;
  tier1MaxKm: number;
  perKmTier2: number;
  maxDistanceKm: number;
  multiShopSurcharge: number;
  peakSurcharge: number;
  peakEnabled: boolean;
  peakHours: string;
  roadFactor: number;
  shipperAppFeeRate: number;
};

type Override = { shipperId: number; shipperName?: string; rate: number };

type ShipperSummary = {
  shipperId: number;
  totalCompletedDeliveries: number;
  totalShippingFee: number;
  totalAppFee: number;
  totalEarnings: number;
  onlineEarnings: number;
  totalCodCollected: number;
  codAppFeeOwed: number;
  walletBalance: number;
  currentAppFeeRate: number;
};

const SUMMARY_API = `${GATEWAY_URL}/api/v1/tracking/admin/shipper-fee-summary`;

const NUM_FIELDS: { key: keyof FeeConfig; label: string; suffix: string }[] = [
  { key: "baseFee", label: "Phí mở cửa", suffix: "đ" },
  { key: "baseKm", label: "Cho số km đầu", suffix: "km" },
  { key: "perKmTier1", label: "Mỗi km tiếp theo", suffix: "đ/km" },
  { key: "tier1MaxKm", label: "Áp dụng đến km", suffix: "km" },
  { key: "perKmTier2", label: "Mỗi km xa hơn", suffix: "đ/km" },
  { key: "maxDistanceKm", label: "Phạm vi giao tối đa", suffix: "km" },
  { key: "multiShopSurcharge", label: "Phụ phí ghép 2 quán", suffix: "đ" },
  { key: "peakSurcharge", label: "Phụ phí giờ cao điểm", suffix: "đ" },
];

const vnd = (n: number) => `${Math.round(n).toLocaleString("vi-VN")}đ`;

/** Tính phí giống backend (DeliveryFeeService.computeFee) để Admin xem thử. */
function previewFee(c: FeeConfig, km: number) {
  let fee = Number(c.baseFee);
  if (km > c.baseKm) fee += Math.ceil(Math.min(km, c.tier1MaxKm) - c.baseKm - 1e-9) * c.perKmTier1;
  if (km > c.tier1MaxKm) fee += Math.ceil(km - c.tier1MaxKm - 1e-9) * c.perKmTier2;
  return Math.round(fee / 1000) * 1000;
}

export function DeliveryFeeSettings() {
  const [config, setConfig] = useState<FeeConfig | null>(null);
  const [overrides, setOverrides] = useState<Override[]>([]);
  const [shippers, setShippers] = useState<Record<string, any>[]>([]) // eslint-disable-line @typescript-eslint/no-explicit-any;
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [newOverride, setNewOverride] = useState<{ shipperId: string; rate: string }>({ shipperId: "", rate: "" });
  const [summary, setSummary] = useState<ShipperSummary[]>([]);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [summaryError, setSummaryError] = useState(false);

  const loadSummary = async () => {
    setSummaryLoading(true);
    setSummaryError(false);
    try {
      const res = await fetch(SUMMARY_API);
      if (!res.ok) throw new Error(String(res.status));
      setSummary(await res.json());
    } catch {
      setSummaryError(true);
    } finally {
      setSummaryLoading(false);
    }
  };

  const load = async () => {
    try {
      const [cRes, oRes] = await Promise.all([fetch(`${API}/config`), fetch(`${API}/shipper-overrides`)]);
      if (cRes.ok) setConfig(await cRes.json());
      if (oRes.ok) setOverrides(await oRes.json());
    } catch {
      setMsg({ ok: false, text: "Không tải được cấu hình phí. Kiểm tra order-service." });
    }
    try {
      setShippers(await dbService.getShippers());
    } catch {
      setShippers([]);
    }
  };

  useEffect(() => {
    load();
    loadSummary();
  }, []);

  const saveConfig = async () => {
    if (!config) return;
    setSaving(true);
    setMsg(null);
    try {
      const res = await fetch(`${API}/config/admin`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(config),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.message || "Lưu thất bại");
      setConfig(data);
      setMsg({ ok: true, text: "✓ Đã lưu biểu phí. Áp dụng cho các đơn đặt từ bây giờ." });
    } catch (e: any) {
      setMsg({ ok: false, text: e.message });
    } finally {
      setSaving(false);
    }
  };

  const saveOverride = async () => {
    const shipperId = Number(newOverride.shipperId);
    const rate = Number(newOverride.rate);
    if (!shipperId || Number.isNaN(rate)) return;
    const s = shippers.find((x) => Number(x.user_id ?? x.userId) === shipperId);
    const res = await fetch(`${API}/shipper-overrides/${shipperId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rate, shipperName: s?.full_name ?? s?.fullName ?? `Shipper #${shipperId}` }),
    });
    if (res.ok) {
      setNewOverride({ shipperId: "", rate: "" });
      load();
    } else {
      const d = await res.json().catch(() => ({}));
      setMsg({ ok: false, text: d?.message || "Không lưu được % riêng" });
    }
  };

  const removeOverride = async (shipperId: number) => {
    await fetch(`${API}/shipper-overrides/${shipperId}`, { method: "DELETE" });
    load();
  };

  // Gộp danh sách shipper (auth) với số liệu phí (tracking) — shipper chưa có đơn vẫn hiện, số liệu = 0
  const summaryRows = useMemo(() => {
    const byId = new Map<number, ShipperSummary>(summary.map((x) => [Number(x.shipperId), x]));
    const rows = shippers.map((sh) => {
      const uid = Number(sh.user_id ?? sh.userId);
      const sm = byId.get(uid);
      byId.delete(uid);
      return { uid, name: sh.full_name ?? sh.fullName ?? `Shipper #${uid}`, phone: sh.phone ?? sh.phone_number ?? "", s: sm };
    });
    byId.forEach((sm, uid) => rows.push({ uid, name: `Shipper #${uid}`, phone: "", s: sm }));
    return rows.sort((a, b) => Number(b.s?.totalShippingFee ?? 0) - Number(a.s?.totalShippingFee ?? 0));
  }, [shippers, summary]);

  const totals = useMemo(
    () =>
      summary.reduce(
        (t, x) => ({
          orders: t.orders + Number(x.totalCompletedDeliveries || 0),
          fee: t.fee + Number(x.totalShippingFee || 0),
          app: t.app + Number(x.totalAppFee || 0),
          earn: t.earn + Number(x.totalEarnings || 0),
          cod: t.cod + Number(x.totalCodCollected || 0),
        }),
        { orders: 0, fee: 0, app: 0, earn: 0, cod: 0 }
      ),
    [summary]
  );

  const examples = useMemo(() => (config ? [2, 4.2, 7, 10.7, 14] : []), [config]);

  if (!config) {
    return <div className="p-6 text-sm text-slate-500">Đang tải cấu hình phí…</div>;
  }

  const set = (k: keyof FeeConfig, v: any) => setConfig({ ...config, [k]: v });

  return (
    <div className="space-y-6">
      {msg && (
        <div className={`px-4 py-3 rounded-xl text-sm font-semibold ${msg.ok ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`}>
          {msg.text}
        </div>
      )}

      {/* Biểu phí ship theo km */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-base font-bold text-slate-800 flex items-center gap-2">
              <Truck className="w-5 h-5 text-blue-600" /> Biểu phí giao hàng theo km
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              Quãng đường lấy theo đường đi xe máy thực tế (Vietmap). Khách trả phí này, Shipper nhận sau khi trừ phí dùng app.
            </p>
          </div>
          <button
            onClick={saveConfig}
            disabled={saving}
            className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-60"
          >
            <Save className="w-4 h-4" /> {saving ? "Đang lưu…" : "Lưu biểu phí"}
          </button>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {NUM_FIELDS.map((f) => (
            <label key={f.key} className="text-xs font-semibold text-slate-600 space-y-1">
              <span>{f.label}</span>
              <div className="flex items-center border border-slate-200 rounded-xl px-3 py-2 focus-within:border-blue-500">
                <input
                  type="number"
                  min={0}
                  value={Number(config[f.key])}
                  onChange={(e) => set(f.key, Number(e.target.value))}
                  className="w-full outline-none text-sm font-bold text-slate-800"
                />
                <span className="text-slate-400 ml-1 whitespace-nowrap">{f.suffix}</span>
              </div>
            </label>
          ))}
          <label className="text-xs font-semibold text-slate-600 space-y-1">
            <span>Khung giờ cao điểm</span>
            <input
              value={config.peakHours}
              onChange={(e) => set("peakHours", e.target.value)}
              placeholder="11-13,17-20"
              className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm font-bold text-slate-800 outline-none focus:border-blue-500"
            />
          </label>
          <label className="text-xs font-semibold text-slate-600 flex items-center gap-2 mt-5">
            <input type="checkbox" checked={config.peakEnabled} onChange={(e) => set("peakEnabled", e.target.checked)} />
            Bật phụ phí giờ cao điểm
          </label>
        </div>

        <div className="mt-5 bg-slate-50 rounded-xl p-4">
          <div className="text-xs font-bold text-slate-600 flex items-center gap-1.5 mb-2">
            <Calculator className="w-4 h-4" /> Xem thử (chưa tính phụ phí)
          </div>
          <div className="flex flex-wrap gap-3">
            {examples.map((km) => (
              <div key={km} className="px-3 py-2 bg-white rounded-lg border border-slate-200 text-xs">
                <span className="text-slate-500">{km} km → </span>
                <b className="text-slate-800">{km > config.maxDistanceKm ? "Ngoài phạm vi" : vnd(previewFee(config, km))}</b>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Phí dùng app Shipper */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs">
        <h3 className="text-base font-bold text-slate-800 flex items-center gap-2">
          <Bike className="w-5 h-5 text-orange-500" /> Phí dùng app của Shipper
        </h3>
        <p className="text-xs text-slate-500 mt-1 mb-4">
          Tính trên phí ship của mỗi đơn, chốt tại thời điểm Shipper nhận đơn. Đơn online: sàn chuyển phần thực nhận vào ví
          Shipper. Đơn COD: phí dùng app được trừ vào ví Shipper.
        </p>

        <div className="flex flex-wrap items-end gap-4">
          <label className="text-xs font-semibold text-slate-600 space-y-1">
            <span>Mức mặc định cho mọi Shipper</span>
            <div className="flex items-center border border-slate-200 rounded-xl px-3 py-2 w-40">
              <input
                type="number"
                min={0}
                max={100}
                step={0.5}
                value={Number(config.shipperAppFeeRate)}
                onChange={(e) => set("shipperAppFeeRate", Number(e.target.value))}
                className="w-full outline-none text-sm font-bold text-slate-800"
              />
              <span className="text-slate-400">%</span>
            </div>
          </label>
          <div className="text-xs text-slate-500 pb-2">
            Ví dụ phí ship 26.000đ → phí dùng app <b>{vnd((26000 * config.shipperAppFeeRate) / 100)}</b>, Shipper nhận{" "}
            <b className="text-emerald-700">{vnd(26000 - (26000 * config.shipperAppFeeRate) / 100)}</b> (bấm "Lưu biểu phí" để áp dụng)
          </div>
        </div>

        <div className="mt-5 border-t border-slate-100 pt-4">
          <div className="text-xs font-bold text-slate-600 mb-2">Mức riêng cho từng Shipper</div>
          <div className="flex flex-wrap items-center gap-2 mb-3">
            <select
              value={newOverride.shipperId}
              onChange={(e) => setNewOverride({ ...newOverride, shipperId: e.target.value })}
              className="border border-slate-200 rounded-xl px-3 py-2 text-sm"
            >
              <option value="">— Chọn Shipper —</option>
              {shippers.map((s) => {
                const uid = s.user_id ?? s.userId;
                return (
                  <option key={uid ?? s.id} value={uid}>
                    {(s.full_name ?? s.fullName ?? "Shipper") + ` (#${uid})`}
                  </option>
                );
              })}
            </select>
            <input
              type="number"
              min={0}
              max={100}
              placeholder="%"
              value={newOverride.rate}
              onChange={(e) => setNewOverride({ ...newOverride, rate: e.target.value })}
              className="border border-slate-200 rounded-xl px-3 py-2 text-sm w-24"
            />
            <button
              onClick={saveOverride}
              className="px-4 py-2 bg-orange-500 hover:bg-orange-600 text-white rounded-xl text-xs font-semibold cursor-pointer"
            >
              Đặt mức riêng
            </button>
          </div>
          {overrides.length === 0 ? (
            <div className="text-xs text-slate-400">Chưa có Shipper nào dùng mức riêng — tất cả áp dụng mức mặc định.</div>
          ) : (
            <div className="divide-y divide-slate-100 border border-slate-100 rounded-xl">
              {overrides.map((o) => (
                <div key={o.shipperId} className="flex items-center justify-between px-4 py-2 text-sm">
                  <span className="text-slate-700">
                    {o.shipperName || `Shipper #${o.shipperId}`} <span className="text-slate-400">#{o.shipperId}</span>
                  </span>
                  <span className="flex items-center gap-3">
                    <b className="text-orange-600">{Number(o.rate)}%</b>
                    <button onClick={() => removeOverride(o.shipperId)} className="text-slate-400 hover:text-red-600 cursor-pointer" title="Về mức mặc định">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Tổng hợp phí ship theo Shipper */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <h3 className="text-base font-bold text-slate-800 flex items-center gap-2">
            <Users className="w-5 h-5 text-orange-500" /> Tổng hợp phí ship theo Shipper
          </h3>
          <button
            onClick={() => { loadSummary(); load(); }}
            className="flex items-center gap-1.5 px-3 py-1.5 border border-slate-200 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${summaryLoading ? "animate-spin" : ""}`} /> Làm mới
          </button>
        </div>
        <p className="text-xs text-slate-500 mt-1 mb-4">
          Chỉ tính các đơn đã giao thành công. Phí dùng app là phần sàn thu; thực nhận = phí ship − phí dùng app.
        </p>

        <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-4">
          {[
            { label: "Đơn đã giao", value: totals.orders.toLocaleString("vi-VN"), cls: "text-slate-800" },
            { label: "Tổng phí ship", value: vnd(totals.fee), cls: "text-slate-800" },
            { label: "Sàn thu (phí dùng app)", value: vnd(totals.app), cls: "text-orange-600" },
            { label: "Shipper thực nhận", value: vnd(totals.earn), cls: "text-emerald-700" },
            { label: "Tiền COD shipper đã thu", value: vnd(totals.cod), cls: "text-sky-700" },
          ].map((k) => (
            <div key={k.label} className="rounded-xl border border-slate-100 bg-slate-50 px-4 py-3">
              <div className="text-[11px] font-semibold text-slate-500">{k.label}</div>
              <div className={`text-lg font-bold tabular-nums ${k.cls}`}>{k.value}</div>
            </div>
          ))}
        </div>

        {summaryError && (
          <div className="text-xs text-red-600 mb-3">Không tải được số liệu từ tracking-service. Bấm "Làm mới" để thử lại.</div>
        )}

        <div className="overflow-x-auto border border-slate-100 rounded-xl">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-[11px] uppercase text-slate-500">
              <tr>
                <th className="text-left px-4 py-2 font-semibold">Shipper</th>
                <th className="text-right px-3 py-2 font-semibold">Đơn giao</th>
                <th className="text-right px-3 py-2 font-semibold">Tổng phí ship</th>
                <th className="text-right px-3 py-2 font-semibold">% phí app</th>
                <th className="text-right px-3 py-2 font-semibold">Phí dùng app</th>
                <th className="text-right px-3 py-2 font-semibold">Thực nhận</th>
                <th className="text-right px-3 py-2 font-semibold">COD đã thu</th>
                <th className="text-right px-4 py-2 font-semibold">Số dư ví</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {summaryRows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-6 text-center text-xs text-slate-400">
                    {summaryLoading ? "Đang tải..." : "Chưa có Shipper nào."}
                  </td>
                </tr>
              ) : (
                summaryRows.map((r) => {
                  const ov = overrides.find((o) => Number(o.shipperId) === r.uid);
                  const rate = r.s?.currentAppFeeRate ?? ov?.rate ?? config.shipperAppFeeRate;
                  const bal = Number(r.s?.walletBalance ?? 0);
                  return (
                    <tr key={r.uid} className="hover:bg-slate-50/60">
                      <td className="px-4 py-2">
                        <div className="font-semibold text-slate-800">{r.name}</div>
                        <div className="text-[11px] text-slate-400">#{r.uid}{r.phone ? ` · ${r.phone}` : ""}</div>
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">{Number(r.s?.totalCompletedDeliveries ?? 0)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{vnd(Number(r.s?.totalShippingFee ?? 0))}</td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {Number(rate)}%{ov && <span className="ml-1 text-[10px] text-orange-500">(riêng)</span>}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums text-orange-600">{vnd(Number(r.s?.totalAppFee ?? 0))}</td>
                      <td className="px-3 py-2 text-right tabular-nums text-emerald-700 font-semibold">{vnd(Number(r.s?.totalEarnings ?? 0))}</td>
                      <td className="px-3 py-2 text-right tabular-nums text-sky-700">{vnd(Number(r.s?.totalCodCollected ?? 0))}</td>
                      <td className={`px-4 py-2 text-right tabular-nums font-semibold ${bal < 0 ? "text-red-600" : "text-slate-800"}`}>{vnd(bal)}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <p className="text-[11px] text-slate-400 mt-2">
          Số dư ví = thực nhận từ đơn online − phí dùng app còn nợ của đơn COD (số âm: shipper đang nợ sàn).
        </p>
      </div>
    </div>
  );
}

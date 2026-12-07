"use client";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export type Lang = "en" | "ms" | "zh";

const en = {
  nav_map: "Solar Map", nav_report: "Get my report", nav_installers: "Installers", nav_dashboard: "State dashboard",
  nav_leads: "My leads", nav_login: "Log in", nav_logout: "Log out",
  hero_tag: "Johor Innovation Challenge · Renewable Energy Adoption Pathway",
  hero_title: "Is your factory roof ready for solar?",
  hero_sub: "SuriaJohor scans every factory roof in Johor's industrial parks, reads your TNB bill with AI, and shows the scheme, savings and payback that fit your business — then connects you to a vetted local installer.",
  hero_cta: "Find my roof", hero_cta2: "See the state dashboard",
  how_title: "How it works",
  how1_t: "1. Find your roof", how1_d: "Pick your factory on the Johor Solar Map. We already know its size and solar potential.",
  how2_t: "2. Snap your TNB bill", how2_d: "AI reads your tariff, kWh and maximum demand in seconds. The photo is never stored.",
  how3_t: "3. Get your pathway", how3_d: "Buy, lease with zero upfront, or finance — compared side by side with real Solar ATAP rules.",
  how4_t: "4. Meet a local installer", how4_d: "Matched SEDA-registered installers who serve your district. Request a quote in one tap.",
  live_title: "Live across Johor's industrial parks",
  stat_roofs: "roofs scanned", stat_mwp: "MWp untapped solar", stat_reports: "solar reports", stat_pipeline: "MWp in installer pipeline",
  map_title: "Johor Solar Map", map_pick: "Click any roof to see its solar potential.",
  legend_high: "High (≥150 kWp)", legend_medium: "Medium (40–150 kWp)", legend_low: "Low (<40 kWp)", legend_existing: "Solar already installed",
  park_untapped: "untapped solar", park_saving: "potential saving / year", park_co2: "CO₂ avoided / year", park_roofs: "roofs",
  roof_size: "Roof size", roof_capacity: "Max system", roof_energy: "Solar energy / year", roof_panels: "panels",
  roof_method_fp: "Estimated from building outline", roof_method_g: "Google Solar API roof scan",
  roof_cta: "Get my solar report", roof_unnamed: "Factory roof",
  new_title: "Your solar report", new_step_bill: "Your electricity use",
  bill_upload: "Upload TNB bill (photo or PDF)", bill_reading: "Reading your bill with AI…",
  bill_or: "or enter manually", bill_tariff: "Tariff", bill_kwh: "Monthly usage (kWh)", bill_md: "Maximum demand (kW)",
  bill_profile: "Operating hours", bill_read_ok: "Bill read", bill_demo: "Demo mode — sample bill used",
  generate: "Generate report", generating: "Calculating…",
  rep_recommended: "Recommended system", rep_saving: "Saving per month", rep_payback: "Payback",
  rep_bill_cut: "of your bill", rep_years: "years", rep_co2: "tonnes CO₂ avoided / year",
  rep_options: "Your three pathways", opt_buy: "Buy outright", opt_lease: "Zero-upfront lease", opt_loan: "Green financing",
  opt_capex: "Upfront cost", opt_irr: "Return (IRR)", opt_25y: "25-year net saving", opt_yearly: "Saving per year",
  opt_term: "Contract", opt_instal: "Monthly instalment", opt_net: "Net cash per month",
  rep_monthly: "Solar vs. your use, month by month", rep_self: "Used on site", rep_export: "Exported (credited at SMP)",
  rep_assumptions: "How we calculated this", rep_share: "Share on WhatsApp", rep_copy: "Copy link",
  rep_installers: "Matched local installers", rep_quote: "Request quote", rep_quote_sent: "Quote request sent",
  q_name: "Your name", q_phone: "Phone", q_company: "Company", q_send: "Send request",
  sample_badge: "Sample", seda_badge: "SEDA registered",
  dash_title: "Johor solar adoption dashboard", dash_funnel: "Adoption funnel", dash_parks: "Industrial parks",
  dash_guard: "Cost guard (paid APIs)", dash_mix: "Tariff mix of reports",
  leads_title: "Quote requests", leads_empty: "No leads yet.", login_title: "Log in", login_demo: "Demo accounts",
  loading: "Loading…", error: "Something went wrong",
};

type Dict = typeof en;

const ms: Dict = {
  nav_map: "Peta Solar", nav_report: "Dapatkan laporan", nav_installers: "Pemasang", nav_dashboard: "Papan pemuka negeri",
  nav_leads: "Petunjuk saya", nav_login: "Log masuk", nav_logout: "Log keluar",
  hero_tag: "Johor Innovation Challenge · Laluan Penerimagunaan Tenaga Boleh Baharu",
  hero_title: "Adakah bumbung kilang anda sedia untuk solar?",
  hero_sub: "SuriaJohor mengimbas setiap bumbung kilang di taman perindustrian Johor, membaca bil TNB anda dengan AI, dan menunjukkan skim, penjimatan dan tempoh pulangan yang sesuai — kemudian menghubungkan anda dengan pemasang tempatan yang disahkan.",
  hero_cta: "Cari bumbung saya", hero_cta2: "Lihat papan pemuka negeri",
  how_title: "Cara ia berfungsi",
  how1_t: "1. Cari bumbung anda", how1_d: "Pilih kilang anda di Peta Solar Johor. Kami sudah tahu saiz dan potensi solarnya.",
  how2_t: "2. Ambil gambar bil TNB", how2_d: "AI membaca tarif, kWh dan permintaan maksimum dalam beberapa saat. Gambar tidak disimpan.",
  how3_t: "3. Dapatkan laluan anda", how3_d: "Beli, pajak tanpa bayaran pendahuluan, atau pembiayaan — dibandingkan dengan peraturan Solar ATAP sebenar.",
  how4_t: "4. Jumpa pemasang tempatan", how4_d: "Pemasang berdaftar SEDA yang berkhidmat di daerah anda. Minta sebut harga dengan satu ketikan.",
  live_title: "Secara langsung di taman perindustrian Johor",
  stat_roofs: "bumbung diimbas", stat_mwp: "MWp solar belum diguna", stat_reports: "laporan solar", stat_pipeline: "MWp dalam saluran pemasang",
  map_title: "Peta Solar Johor", map_pick: "Klik mana-mana bumbung untuk melihat potensi solarnya.",
  legend_high: "Tinggi (≥150 kWp)", legend_medium: "Sederhana (40–150 kWp)", legend_low: "Rendah (<40 kWp)", legend_existing: "Sudah ada solar",
  park_untapped: "solar belum diguna", park_saving: "potensi jimat / tahun", park_co2: "CO₂ dielak / tahun", park_roofs: "bumbung",
  roof_size: "Saiz bumbung", roof_capacity: "Sistem maksimum", roof_energy: "Tenaga solar / tahun", roof_panels: "panel",
  roof_method_fp: "Dianggar daripada garis bangunan", roof_method_g: "Imbasan bumbung Google Solar API",
  roof_cta: "Dapatkan laporan solar saya", roof_unnamed: "Bumbung kilang",
  new_title: "Laporan solar anda", new_step_bill: "Penggunaan elektrik anda",
  bill_upload: "Muat naik bil TNB (gambar atau PDF)", bill_reading: "AI sedang membaca bil anda…",
  bill_or: "atau isi secara manual", bill_tariff: "Tarif", bill_kwh: "Penggunaan bulanan (kWh)", bill_md: "Permintaan maksimum (kW)",
  bill_profile: "Waktu operasi", bill_read_ok: "Bil dibaca", bill_demo: "Mod demo — bil contoh digunakan",
  generate: "Jana laporan", generating: "Mengira…",
  rep_recommended: "Sistem dicadangkan", rep_saving: "Jimat sebulan", rep_payback: "Tempoh pulangan",
  rep_bill_cut: "daripada bil anda", rep_years: "tahun", rep_co2: "tan CO₂ dielak / tahun",
  rep_options: "Tiga laluan anda", opt_buy: "Beli terus", opt_lease: "Pajakan tanpa pendahuluan", opt_loan: "Pembiayaan hijau",
  opt_capex: "Kos pendahuluan", opt_irr: "Pulangan (IRR)", opt_25y: "Jimat bersih 25 tahun", opt_yearly: "Jimat setahun",
  opt_term: "Kontrak", opt_instal: "Ansuran bulanan", opt_net: "Tunai bersih sebulan",
  rep_monthly: "Solar berbanding penggunaan anda, setiap bulan", rep_self: "Diguna di premis", rep_export: "Dieksport (dikreditkan pada SMP)",
  rep_assumptions: "Cara kami mengira", rep_share: "Kongsi di WhatsApp", rep_copy: "Salin pautan",
  rep_installers: "Pemasang tempatan yang sepadan", rep_quote: "Minta sebut harga", rep_quote_sent: "Permintaan sebut harga dihantar",
  q_name: "Nama anda", q_phone: "Telefon", q_company: "Syarikat", q_send: "Hantar permintaan",
  sample_badge: "Contoh", seda_badge: "Berdaftar SEDA",
  dash_title: "Papan pemuka penerimagunaan solar Johor", dash_funnel: "Corong penerimagunaan", dash_parks: "Taman perindustrian",
  dash_guard: "Kawalan kos (API berbayar)", dash_mix: "Campuran tarif laporan",
  leads_title: "Permintaan sebut harga", leads_empty: "Tiada petunjuk lagi.", login_title: "Log masuk", login_demo: "Akaun demo",
  loading: "Memuatkan…", error: "Ada masalah",
};

const zh: Dict = {
  nav_map: "太阳能地图", nav_report: "获取报告", nav_installers: "安装商", nav_dashboard: "州政府仪表板",
  nav_leads: "我的客户", nav_login: "登录", nav_logout: "登出",
  hero_tag: "柔佛创新挑战赛 · 再生能源采用路径",
  hero_title: "您的工厂屋顶适合装太阳能吗？",
  hero_sub: "SuriaJohor 扫描柔佛工业区的每一个工厂屋顶，用 AI 读取您的 TNB 电费单，算出最适合您的计划、节省和回本期——再为您配对经过审核的本地安装商。",
  hero_cta: "找到我的屋顶", hero_cta2: "查看州政府仪表板",
  how_title: "如何运作",
  how1_t: "1. 找到您的屋顶", how1_d: "在柔佛太阳能地图上选择您的工厂。我们已经知道它的面积和太阳能潜力。",
  how2_t: "2. 拍下 TNB 电费单", how2_d: "AI 几秒内读出电价类别、用电量和最大需求。照片不会被保存。",
  how3_t: "3. 获取您的路径", how3_d: "直接购买、零首付租赁或绿色融资——按真实 Solar ATAP 规则并排比较。",
  how4_t: "4. 联系本地安装商", how4_d: "配对服务您所在地区的 SEDA 注册安装商，一键索取报价。",
  live_title: "柔佛工业区实时数据",
  stat_roofs: "已扫描屋顶", stat_mwp: "MWp 未开发太阳能", stat_reports: "份太阳能报告", stat_pipeline: "MWp 安装商项目",
  map_title: "柔佛太阳能地图", map_pick: "点击任何屋顶查看其太阳能潜力。",
  legend_high: "高（≥150 kWp）", legend_medium: "中（40–150 kWp）", legend_low: "低（<40 kWp）", legend_existing: "已安装太阳能",
  park_untapped: "未开发太阳能", park_saving: "每年潜在节省", park_co2: "每年减少 CO₂", park_roofs: "个屋顶",
  roof_size: "屋顶面积", roof_capacity: "最大系统", roof_energy: "每年太阳能发电", roof_panels: "块板",
  roof_method_fp: "根据建筑轮廓估算", roof_method_g: "Google Solar API 屋顶扫描",
  roof_cta: "获取我的太阳能报告", roof_unnamed: "工厂屋顶",
  new_title: "您的太阳能报告", new_step_bill: "您的用电情况",
  bill_upload: "上传 TNB 电费单（照片或 PDF）", bill_reading: "AI 正在读取您的电费单…",
  bill_or: "或手动输入", bill_tariff: "电价类别", bill_kwh: "每月用电量（kWh）", bill_md: "最大需求（kW）",
  bill_profile: "营业时间", bill_read_ok: "电费单已读取", bill_demo: "演示模式——使用示例电费单",
  generate: "生成报告", generating: "计算中…",
  rep_recommended: "建议系统", rep_saving: "每月节省", rep_payback: "回本期",
  rep_bill_cut: "的电费", rep_years: "年", rep_co2: "吨 CO₂ / 年",
  rep_options: "三种路径", opt_buy: "直接购买", opt_lease: "零首付租赁", opt_loan: "绿色融资",
  opt_capex: "首付成本", opt_irr: "回报率（IRR）", opt_25y: "25 年净节省", opt_yearly: "每年节省",
  opt_term: "合约", opt_instal: "每月分期", opt_net: "每月净现金",
  rep_monthly: "每月太阳能发电与用电对比", rep_self: "现场自用", rep_export: "输出（按 SMP 计价）",
  rep_assumptions: "计算方法", rep_share: "分享到 WhatsApp", rep_copy: "复制链接",
  rep_installers: "配对的本地安装商", rep_quote: "索取报价", rep_quote_sent: "报价请求已发送",
  q_name: "您的名字", q_phone: "电话", q_company: "公司", q_send: "发送请求",
  sample_badge: "示例", seda_badge: "SEDA 注册",
  dash_title: "柔佛太阳能采用仪表板", dash_funnel: "采用漏斗", dash_parks: "工业区",
  dash_guard: "费用保护（付费 API）", dash_mix: "报告电价类别分布",
  leads_title: "报价请求", leads_empty: "暂无客户。", login_title: "登录", login_demo: "演示账号",
  loading: "加载中…", error: "出错了",
};

const DICTS: Record<Lang, Dict> = { en, ms, zh };
export type TKey = keyof Dict;

const Ctx = createContext<{ lang: Lang; setLang: (l: Lang) => void; t: (k: TKey) => string }>({
  lang: "en", setLang: () => {}, t: (k) => en[k],
});

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>("en");
  useEffect(() => {
    const saved = window.localStorage.getItem("sj_lang") as Lang | null;
    // The saved language lives in localStorage, readable only after mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (saved && saved in DICTS) setLangState(saved);
  }, []);
  const setLang = (l: Lang) => { setLangState(l); window.localStorage.setItem("sj_lang", l); };
  return <Ctx.Provider value={{ lang, setLang, t: (k) => DICTS[lang][k] ?? en[k] }}>{children}</Ctx.Provider>;
}

export const useI18n = () => useContext(Ctx);

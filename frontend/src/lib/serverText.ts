// The backend writes a report's checks, reasons and installer match notes in English, and old reports keep
// that English. This turns those fixed sentences into Malay or Chinese as they are shown. A sentence it does
// not know (an installer's own note, a company description) stays as written.
import type { Lang } from "@/lib/i18n";

type Out = { ms: string; zh: string };
type Rule = [RegExp, (m: RegExpMatchArray) => Out];

const s = (ms: string, zh: string) => () => ({ ms, zh });

const RULES: Rule[] = [
  // Pathway checks: what has to be true first, and who does it.
  [/^You own the building\.$/, s("Anda memiliki bangunan ini.", "您拥有这栋建筑。")],
  [/^We don't know who owns the building\.$/, s("Kami tidak tahu siapa pemilik bangunan ini.", "我们不知道这栋建筑归谁所有。")],
  [/^Confirm if you own or rent the premises\.$/, s("Sahkan sama ada anda memiliki atau menyewa premis.", "请确认您是自有还是租用该厂房。")],
  [/^The landlord does not agree to panels on the roof\.$/, s("Tuan rumah tidak bersetuju panel dipasang di bumbung.", "房东不同意在屋顶安装太阳能板。")],
  [/^Offer a share of the saving, or choose an option that needs no roof\.$/, s("Tawarkan sebahagian penjimatan, atau pilih pilihan yang tidak memerlukan bumbung.", "可与房东分享节省的电费，或选择不需要屋顶的方案。")],
  [/^The landlord agrees in principle\.$/, s("Tuan rumah bersetuju secara prinsip.", "房东原则上同意。")],
  [/^Get the agreement in writing, including access and removal\.$/, s("Dapatkan persetujuan bertulis, termasuk akses dan pembukaan semula.", "请取得书面同意，包括出入和拆除安排。")],
  [/^You rent, so the landlord must agree first\.$/, s("Anda menyewa, jadi tuan rumah mesti bersetuju dahulu.", "您是租户，需要先得到房东同意。")],
  [/^Ask the landlord for written consent\.$/, s("Minta persetujuan bertulis daripada tuan rumah.", "请向房东索取书面同意。")],
  [/^Your lease has ([\d.,]+) years left, but this needs about ([\d.,]+) years\.$/, (m) => ({ ms: `Sewaan anda tinggal ${m[1]} tahun, tetapi ini memerlukan kira-kira ${m[2]} tahun.`, zh: `您的租约还剩 ${m[1]} 年，但此方案约需 ${m[2]} 年。` })],
  [/^Extend the lease or agree who takes over the system\.$/, s("Lanjutkan sewaan atau setuju siapa mengambil alih sistem.", "请延长租约，或约定由谁接手系统。")],
  [/^The roof must be strong enough for panels\.$/, s("Bumbung mesti cukup kuat untuk panel.", "屋顶必须足够坚固，能承受太阳能板。")],
  [/^Get a site visit and a structural check\.$/, s("Dapatkan lawatan tapak dan pemeriksaan struktur.", "安排现场勘查和结构检查。")],
  [/^The design needs a ([\d,.]+) kW inverter\. ATAP allows ([\d,.]+) kW here\.$/, (m) => ({ ms: `Reka bentuk ini memerlukan inverter ${m[1]} kW. ATAP membenarkan ${m[2]} kW di sini.`, zh: `此设计需要 ${m[1]} kW 的逆变器，但 ATAP 在此只允许 ${m[2]} kW。` })],
  [/^Reduce the design to ([\d,.]+) kWp or less\.$/, (m) => ({ ms: `Kurangkan reka bentuk kepada ${m[1]} kWp atau kurang.`, zh: `请将设计缩小到 ${m[1]} kWp 或以下。` })],
  [/^Size fits an estimated maximum demand of ([\d,.]+) kW\.$/, (m) => ({ ms: `Saiz sesuai dengan anggaran permintaan maksimum ${m[1]} kW.`, zh: `规模符合估算的最大需求 ${m[1]} kW。` })],
  [/^Confirm with 12 months of maximum demand records\.$/, s("Sahkan dengan rekod permintaan maksimum 12 bulan.", "请用 12 个月的最大需求记录确认。")],
  [/^Inverter size ([\d,.]+) kW is within your ([\d,.]+) kW limit\.$/, (m) => ({ ms: `Saiz inverter ${m[1]} kW berada dalam had ${m[2]} kW anda.`, zh: `逆变器 ${m[1]} kW，在您的 ${m[2]} kW 上限之内。` })],
  [/^Multi-tenant premises cannot join Solar ATAP\.$/, s("Premis berbilang penyewa tidak boleh menyertai Solar ATAP.", "多租户厂房不能申请 Solar ATAP。")],
  [/^Look at the Green Electricity Tariff instead\.$/, s("Pertimbangkan Tarif Elektrik Hijau.", "可以考虑绿色电力电价（GET）。")],
  [/^Businesses that also generate power, such as co-generation, cannot join ATAP\.$/, s("Perniagaan yang turut menjana kuasa, seperti ko-penjanaan, tidak boleh menyertai ATAP.", "自行发电（如热电联产）的企业不能申请 ATAP。")],
  [/^Ask TNB about self-consumption solar\.$/, s("Tanya TNB tentang solar untuk kegunaan sendiri.", "向 TNB 咨询自用太阳能。")],
  [/^You already have a solar arrangement\.$/, s("Anda sudah mempunyai perjanjian solar.", "您已有太阳能安排。")],
  [/^End the current contract before joining ATAP\.$/, s("Tamatkan kontrak semasa sebelum menyertai ATAP.", "加入 ATAP 前需先结束现有合约。")],
  [/^Above 72 kW, a Connection Assessment Study is needed\.$/, s("Melebihi 72 kW, Kajian Penilaian Sambungan diperlukan.", "超过 72 kW 需要做并网评估研究。")],
  [/^The installer arranges the study with TNB\.$/, s("Pemasang menguruskan kajian itu dengan TNB.", "由安装商向 TNB 安排该研究。")],
  [/^Tax allowance \(GITA\): claim 60% of the cost against tax if you pay for it by 31 Dec 2026\.$/, s("Elaun cukai (GITA): tuntut 60% kos terhadap cukai jika anda membayarnya sebelum 31 Dis 2026.", "税务津贴（GITA）：在 2026 年 12 月 31 日前付款，可用成本的 60% 抵税。")],
  [/^From 2027, solar on its own is proposed to lose this\. Ask your accountant\.$/, s("Mulai 2027, solar sahaja dicadangkan tidak lagi layak. Tanya akauntan anda.", "2027 年起，单独的太阳能拟不再符合资格。请咨询您的会计师。")],
  [/^You need RM([\d,]+) in cash\.$/, (m) => ({ ms: `Anda memerlukan RM${m[1]} tunai.`, zh: `您需要 RM${m[1]} 现金。` })],
  [/^Confirm your cash budget\.$/, s("Sahkan bajet tunai anda.", "请确认您的现金预算。")],
  [/^It costs RM([\d,]+), above your RM([\d,]+) budget\.$/, (m) => ({ ms: `Kosnya RM${m[1]}, melebihi bajet RM${m[2]} anda.`, zh: `成本 RM${m[1]}，超出您 RM${m[2]} 的预算。` })],
  [/^Use a loan or a zero-upfront lease, or draw a smaller system\.$/, s("Gunakan pinjaman atau pajakan tanpa bayaran pendahuluan, atau reka sistem yang lebih kecil.", "可用贷款或零首付租赁，或设计更小的系统。")],
  [/^The cost is within your cash budget\.$/, s("Kos berada dalam bajet tunai anda.", "成本在您的现金预算之内。")],
  [/^Over (\d+) years, the saving covers the instalment\.$/, (m) => ({ ms: `Dalam ${m[1]} tahun, penjimatan menampung ansuran.`, zh: `在 ${m[1]} 年内，节省的电费足以支付分期付款。` })],
  [/^Even over (\d+) years you pay about RM([\d,]+) a month more than you save\.$/, (m) => ({ ms: `Walaupun dalam ${m[1]} tahun, anda membayar kira-kira RM${m[2]} sebulan lebih daripada penjimatan.`, zh: `即使分 ${m[1]} 年，您每月仍比节省的多付约 RM${m[2]}。` })],
  [/^Check that your cash flow can carry this, or draw a smaller system\.$/, s("Pastikan aliran tunai anda mampu menampungnya, atau reka sistem yang lebih kecil.", "请确认现金流能否承担，或设计更小的系统。")],
  [/^A bank must approve the loan\.$/, s("Bank mesti meluluskan pinjaman.", "贷款需要银行批准。")],
  [/^Prepare the document list below\.$/, s("Sediakan senarai dokumen di bawah.", "请准备下方的文件清单。")],
  [/^You sign for about (\d+) years\.$/, (m) => ({ ms: `Anda menandatangani kontrak kira-kira ${m[1]} tahun.`, zh: `合约期约 ${m[1]} 年。` })],
  [/^Compare the price, yearly increase and exit terms from two or more companies\.$/, s("Bandingkan harga, kenaikan tahunan dan syarat keluar daripada dua syarikat atau lebih.", "比较两家或以上公司的价格、每年涨幅和退出条款。")],
  [/^The solar company pays for the system\.$/, s("Syarikat solar membayar sistem itu.", "系统费用由太阳能公司支付。")],
  [/^At 1 MW and above, self-use solar needs a battery of at least 1 hour, and extra government charges apply\.$/, s("Pada 1 MW dan ke atas, solar kegunaan sendiri memerlukan bateri sekurang-kurangnya 1 jam, dan caj kerajaan tambahan dikenakan.", "1 MW 及以上的自用太阳能需配至少 1 小时的电池，并需缴付额外政府费用。")],
  [/^Ask the installer to price the battery\.$/, s("Minta pemasang memberi harga bateri.", "请安装商报价电池。")],
  [/^Self-use solar has no size limit for businesses below 1 MW\.$/, s("Solar kegunaan sendiri tiada had saiz untuk perniagaan di bawah 1 MW.", "1 MW 以下的企业自用太阳能没有规模上限。")],
  [/^You would not earn the cost back in the ([\d.]+) years left on your lease\.$/, (m) => ({ ms: `Anda tidak akan mendapat balik kos dalam ${m[1]} tahun baki sewaan anda.`, zh: `在剩余 ${m[1]} 年的租约内无法收回成本。` })],
  [/^Extend the lease first, or choose an option with no upfront cost\.$/, s("Lanjutkan sewaan dahulu, atau pilih pilihan tanpa kos pendahuluan.", "请先延长租约，或选择无需首付的方案。")],
  [/^Places are limited\.$/, s("Tempat adalah terhad.", "名额有限。")],
  [/^Ask TNB if places are open\.$/, s("Tanya TNB sama ada masih ada tempat.", "向 TNB 询问是否还有名额。")],
  [/^You use less than one 1,000 kWh block a month\.$/, s("Penggunaan anda kurang daripada satu blok 1,000 kWh sebulan.", "您每月用电不足一个 1,000 kWh 单位。")],
  [/^No roof, landlord consent or installation needed\.$/, s("Tidak perlu bumbung, persetujuan tuan rumah atau pemasangan.", "无需屋顶、房东同意或安装。")],
  [/^The extra charge is about RM([\d,]+) a year\. A fuel adjustment of about RM([\d,]+) may be waived\.$/, (m) => ({ ms: `Caj tambahan kira-kira RM${m[1]} setahun. Pelarasan bahan api kira-kira RM${m[2]} mungkin dikecualikan.`, zh: `每年额外费用约 RM${m[1]}，约 RM${m[2]} 的燃料调整费可能获豁免。` })],
  [/^Ask TNB to confirm the waiver for your account\. The fuel adjustment changes monthly\.$/, s("Minta TNB sahkan pengecualian untuk akaun anda. Pelarasan bahan api berubah setiap bulan.", "请 TNB 确认您账户的豁免。燃料调整费每月变动。")],
  // Why this option is the best one.
  [/^Every option has something that stops it\. See what to change below\.$/, s("Setiap pilihan ada penghalang. Lihat apa yang perlu diubah di bawah.", "每个方案都有障碍。请看下方需要改变什么。")],
  [/^It is the fastest way to use green electricity, because nothing is installed\.$/, s("Ini cara terpantas untuk menggunakan elektrik hijau, kerana tiada apa yang perlu dipasang.", "这是使用绿色电力最快的方式，因为无需安装任何设备。")],
  [/^The rooftop options are stopped by the facts you gave, and this one needs no roof\.$/, s("Pilihan bumbung terhalang oleh maklumat yang anda beri, dan pilihan ini tidak memerlukan bumbung.", "根据您提供的信息，屋顶方案不可行，而此方案不需要屋顶。")],
  [/^It needs no money upfront and gives the best long-term value among those options\.$/, s("Ia tidak memerlukan wang pendahuluan dan memberi nilai jangka panjang terbaik antara pilihan itu.", "它无需首付，并在这些方案中长期价值最高。")],
  [/^It gives the best long-term value of the options that work for you\.$/, s("Ia memberi nilai jangka panjang terbaik antara pilihan yang sesuai untuk anda.", "在适合您的方案中，它的长期价值最高。")],
  [/^A typical list\. Each bank decides its own documents, rate and approval\.$/, s("Senarai biasa. Setiap bank menentukan dokumen, kadar dan kelulusannya sendiri.", "这是常见清单。每家银行自行决定所需文件、利率和审批。")],
  [/^Roof too small for a commercial system \(< 3 kWp\)\.$/, s("Bumbung terlalu kecil untuk sistem komersial (< 3 kWp).", "屋顶太小，不适合商用系统（< 3 kWp）。")],
  // Installer match reasons.
  [/^Johor office in (.+?) \(your district\)$/, (m) => ({ ms: `Pejabat Johor di ${m[1]} (daerah anda)`, zh: `柔佛办事处位于 ${m[1]}（您所在的县）` })],
  [/^Johor office in (.+?) \(next door\)$/, (m) => ({ ms: `Pejabat Johor di ${m[1]} (daerah bersebelahan)`, zh: `柔佛办事处位于 ${m[1]}（邻近的县）` })],
  [/^Johor office in (.+)$/, (m) => ({ ms: `Pejabat Johor di ${m[1]}`, zh: `柔佛办事处位于 ${m[1]}` })],
  [/^SEDA registered PV service provider$/, s("Penyedia perkhidmatan PV berdaftar SEDA", "SEDA 注册光伏服务商")],
  [/^(\d+) named Johor factory jobs?, ([\d,]+) kWp$/, (m) => ({ ms: `${m[1]} projek kilang Johor yang dinamakan, ${m[2]} kWp`, zh: `${m[1]} 个有名可查的柔佛工厂项目，${m[2]} kWp` })],
  [/^(\d+) named Johor factory jobs?$/, (m) => ({ ms: `${m[1]} projek kilang Johor yang dinamakan`, zh: `${m[1]} 个有名可查的柔佛工厂项目` })],
  [/^Has done jobs this size$/, s("Pernah membuat projek sebesar ini", "做过同等规模的项目")],
  [/^Takes ([\d,]+)-([\d,]+) kWp systems$/, (m) => ({ ms: `Menerima sistem ${m[1]}-${m[2]} kWp`, zh: `承接 ${m[1]}-${m[2]} kWp 的系统` })],
  [/^Demo account: request a quote, then switch to View as Installer$/, s("Akaun demo: minta sebut harga, kemudian tukar kepada Lihat sebagai Pemasang", "演示账户：请求报价后，切换为“查看身份：安装商”")],
];

// The seven listed installers' own descriptions. Matched word for word, so an edited description shows as written.
const EXACT: Record<string, Out> = {
  "Johor Bahru solar company for factories and warehouses. Did a 508 kWp industrial roof in Kempas. Buy, instalment, lease or zero-upfront PPA.":
    { ms: "Syarikat solar Johor Bahru untuk kilang dan gudang. Pernah memasang bumbung industri 508 kWp di Kempas. Beli, ansuran, pajakan atau PPA tanpa bayaran pendahuluan.", zh: "新山太阳能公司，服务工厂和仓库。曾在甘拔完成 508 kWp 的工业屋顶。可购买、分期、租赁或零首付 PPA。" },
  "National C&I solar company with a Johor Bahru branch. Rooftop and ground systems from 50 kWp to 5 MWp. Cash, green loan, PPA or lease; battery storage.":
    { ms: "Syarikat solar komersial dan industri nasional dengan cawangan di Johor Bahru. Sistem bumbung dan darat dari 50 kWp hingga 5 MWp. Tunai, pinjaman hijau, PPA atau pajakan; storan bateri.", zh: "全国性工商业太阳能公司，在新山设有分行。屋顶和地面系统，50 kWp 至 5 MWp。现金、绿色贷款、PPA 或租赁；提供电池储能。" },
  "C&I solar and battery storage, with a branch in Masai. Did a factory rooftop for AJIYA in Segamat. Offers zero-upfront PPA.":
    { ms: "Solar komersial dan industri serta storan bateri, dengan cawangan di Masai. Pernah memasang bumbung kilang AJIYA di Segamat. Menawarkan PPA tanpa bayaran pendahuluan.", zh: "工商业太阳能和电池储能，在马赛设有分行。曾为昔加末的 AJIYA 完成工厂屋顶。提供零首付 PPA。" },
  "Johor solar company with an office in Senai. Commercial and industrial roof-mount solar and battery storage.":
    { ms: "Syarikat solar Johor dengan pejabat di Senai. Solar bumbung komersial dan industri serta storan bateri.", zh: "柔佛太阳能公司，在士乃设有办事处。工商业屋顶太阳能和电池储能。" },
  "Bursa-listed solar EPCC with a Batu Pahat branch. Built 39 MWp of rooftop solar across six Ramatex textile sites in Johor. Offers PPA and battery storage.":
    { ms: "Syarikat EPCC solar tersenarai di Bursa dengan cawangan di Batu Pahat. Membina 39 MWp solar bumbung di enam tapak tekstil Ramatex di Johor. Menawarkan PPA dan storan bateri.", zh: "马交所上市的太阳能 EPCC 公司，在峇株巴辖设有分行。在柔佛六个 Ramatex 纺织厂区建成 39 MWp 屋顶太阳能。提供 PPA 和电池储能。" },
  "Bursa-listed C&I solar company with a Johor Bahru office. Johor factory roofs include Senai (628 kWp) and Ulu Tiram (352 kWp). Offers financing and battery storage.":
    { ms: "Syarikat solar komersial dan industri tersenarai di Bursa dengan pejabat di Johor Bahru. Bumbung kilang di Johor termasuk Senai (628 kWp) dan Ulu Tiram (352 kWp). Menawarkan pembiayaan dan storan bateri.", zh: "马交所上市的工商业太阳能公司，在新山设有办事处。柔佛工厂屋顶项目包括士乃（628 kWp）和乌鲁地南（352 kWp）。提供融资和电池储能。" },
  "Johor Bahru electrical contractor since 1985. Factory, office and retail rooftops, including a 376 kWp factory roof in Johor. Buy or PPA.":
    { ms: "Kontraktor elektrik Johor Bahru sejak 1985. Bumbung kilang, pejabat dan kedai, termasuk bumbung kilang 376 kWp di Johor. Beli atau PPA.", zh: "自 1985 年起的新山电气承包商。工厂、办公楼和零售屋顶，包括柔佛一个 376 kWp 的工厂屋顶。可购买或 PPA。" },
};

const WHO: Record<string, Out> = {
  You: { ms: "Anda", zh: "您" }, Installer: { ms: "Pemasang", zh: "安装商" }, Bank: { ms: "Bank", zh: "银行" },
  TNB: { ms: "TNB", zh: "TNB" }, Landlord: { ms: "Tuan rumah", zh: "房东" },
};

const DOCS: Record<string, Out> = {
  ssm: { ms: "Pendaftaran syarikat (SSM)", zh: "公司注册（SSM）" },
  bills: { ms: "Bil TNB 12 bulan terakhir, menunjukkan permintaan maksimum", zh: "最近 12 个月的 TNB 账单（显示最大需求）" },
  accounts: { ms: "Penyata kewangan 2 tahun terakhir", zh: "最近 2 年的财务报表" },
  bank: { ms: "Penyata bank 6 bulan terakhir", zh: "最近 6 个月的银行对账单" },
  quote: { ms: "Sebut harga daripada pemasang berdaftar SEDA", zh: "SEDA 注册安装商的报价" },
  property: { ms: "Bukti pemilikan, atau persetujuan bertulis tuan rumah", zh: "产权证明，或房东的书面同意" },
  approval: { ms: "Resolusi pengarah untuk mengambil pinjaman", zh: "董事会贷款决议" },
};

/** One backend sentence in the reader's language, or as written when it is not a known one. */
export function serverText(text: string | null | undefined, lang: Lang): string {
  if (!text || lang === "en") return text ?? "";
  if (EXACT[text]) return EXACT[text][lang];
  for (const [re, make] of RULES) {
    const m = text.match(re);
    if (m) return make(m)[lang];
  }
  return text;
}

export const whoText = (who: string, lang: Lang) => (lang === "en" ? who : WHO[who]?.[lang] ?? who);

export const docText = (id: string, name: string, lang: Lang) => (lang === "en" ? name : DOCS[id]?.[lang] ?? name);

/** Dates in the reader's language: "8 Dec" / "8 Dis" / "12月8日". */
export const localeOf = (lang: Lang) => (lang === "ms" ? "ms-MY" : lang === "zh" ? "zh-CN" : "en-GB");

from pathlib import Path
import shutil

import nbformat as nbf


ROOT = Path(__file__).resolve().parent
TARGET = ROOT / "glyphostate.ipynb"
BACKUP = ROOT / "glyphostate_legacy.ipynb"

if TARGET.exists() and not BACKUP.exists():
    shutil.copy2(TARGET, BACKUP)

nb = nbf.v4.new_notebook()
nb.metadata = {
    "kernelspec": {"display_name": "Python 3", "language": "python", "name": "python3"},
    "language_info": {"name": "python", "version": "3"},
}

cells = []

cells.append(nbf.v4.new_markdown_cell(r"""# 草甘膦中试氧化：催化剂活性分析（流程图校正版）

本版本依据 `流程图/1.png`、`流程图/2.png`、`流程图/3.png` 重建物料衡算边界，并修正旧版本中的关键问题：

- 一级反应器有两股液相入口：`131FT_0104` 直供双甘膦料液，以及 `131FT_0107` 催化剂浆料。
- `131FT_0107` 来自过滤回收催化剂经配料/分散后返回反应器；其液相中 PMIDA 浓度未测，不能直接等同于溶解槽浓度。
- 因此，当前数据不能唯一识别一级转化率、绝对速率常数或单位催化剂本征活性。本笔记本改用**混合入口浓度敏感性分析**，并只把结果称为“表观指标”。
- 化验与 DCS 仅在准稳态窗口内按小时对齐；非稳态响应需要动态模型，不能把同一时间的各取样点视为同一物料团。
- 收率计算区分“出口总 PMG”与“扣除进料已有 PMG 后的净生成量”。

> 红线：本版本不会依据两个历史加剂事件自动推荐补加 kg 数，也不会从被动运行数据拟合 Arrhenius 活化能。
"""))

cells.append(nbf.v4.new_markdown_cell(r"""## 1. 流程图确认的系统边界

反应系统与催化剂过滤回用如下。一级反应器入口的催化剂浆料并不是一个成分已知的纯水流，也不是可以直接忽略的内部数值；它由回收催化剂、夹带母液和配料/分散所用原料液共同组成。

![氧化反应系统](流程图/2.png)

![催化剂过滤与配料回用](流程图/3.png)

一级反应器的正确混合入口浓度应写成：

$$C_{mix}=\frac{Q_d C_0+Q_c C_c}{Q_d+Q_c}$$

其中 $Q_d=131FT\_0104$，$Q_c=131FT\_0107$，$C_0$ 为溶解槽 PMIDA，$C_c$ 为催化剂浆料 PMIDA。当前缺少 $C_c$，所以后续用参数 $\alpha$ 表示浆料液相中新鲜原料液占比，并假设：

$$C_c(\alpha)=\alpha C_0+(1-\alpha)C_2,\quad 0\le\alpha\le1$$

这不是在断言真实组成，而是在展示缺失测量对结果造成的范围。
"""))

cells.append(nbf.v4.new_code_cell(r"""from pathlib import Path
import zipfile
import numpy as np
import pandas as pd
import matplotlib.pyplot as plt
from matplotlib import font_manager

ROOT = Path.cwd()
RT_PATH = ROOT / "实时数据-已分类v2.xlsx"
ANA_PATH = ROOT / "草甘膦中试氧化工序取样分析数据-已整理v2.xlsx"
FLOW_DIR = ROOT / "流程图"

for p in [RT_PATH, ANA_PATH, FLOW_DIR / "1.png", FLOW_DIR / "2.png", FLOW_DIR / "3.png"]:
    if not p.exists():
        raise FileNotFoundError(f"缺少输入文件：{p}")

font_candidates = [
    Path("/System/Library/Fonts/Hiragino Sans GB.ttc"),
    Path("/System/Library/Fonts/STHeiti Medium.ttc"),
    Path("/System/Library/Fonts/Supplemental/Arial Unicode.ttf"),
    Path("/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc"),
    Path("C:/Windows/Fonts/msyh.ttc"),
]
for font_file in font_candidates:
    if font_file.exists():
        font_manager.fontManager.addfont(str(font_file))
        cjk_font = font_manager.FontProperties(fname=str(font_file)).get_name()
        plt.rcParams["font.family"] = "sans-serif"
        plt.rcParams["font.sans-serif"] = [cjk_font, "DejaVu Sans"]
        break
else:
    cjk_font = "DejaVu Sans"
    print("警告：未找到中文字体，图中文字可能缺失。")
plt.rcParams["axes.unicode_minus"] = False
plt.rcParams["figure.figsize"] = (12, 5)

# 分子量采用游离酸口径；如果化验以盐或折纯后的其他口径报告，请在这里修改。
MW_PMIDA = 227.13
MW_PMG = 169.07

# 沿用现场提供的液位-体积标定；这不是从 DCS 数据拟合得到的。
A_SECT = np.pi / 4 * 0.6**2
def level_to_volume(level_pct):
    return 1.41 + A_SECT * 2.5 * level_pct / 100.0

# 分析表全部数据单元格是外部链接公式的缓存值，记录风险但仍可读取缓存值。
with zipfile.ZipFile(ANA_PATH) as zf:
    formula_count = zf.read("xl/worksheets/sheet1.xml").count(b"<f")
    has_external_link = any(name.startswith("xl/externalLinks/") for name in zf.namelist())

print(f"输入目录：{ROOT}")
print(f"绘图中文字体：{cjk_font}")
print(f"分析表外部公式单元格：{formula_count:,}；存在外部链接：{has_external_link}")
print("提示：当前读取的是工作簿缓存值；正式归档应导出为无外链的值文件。")
"""))

cells.append(nbf.v4.new_code_cell(r"""# 化验表：Excel 第1行为长字段名，第2/3行为说明与短代号，数据从第4行开始。
raw_ana = pd.read_excel(ANA_PATH, sheet_name="Plan1")
ana = raw_ana.iloc[2:].rename(columns={"Unnamed: 0": "时间"}).reset_index(drop=True)
ana["时间"] = pd.to_datetime(ana["时间"], errors="coerce")
for c in ana.columns:
    if c != "时间":
        ana[c] = pd.to_numeric(ana[c], errors="coerce")
ana = ana.dropna(subset=["时间"]).sort_values("时间").reset_index(drop=True)

# DCS 表：第1行分类、第2行位号、第3行描述、第4行起为5分钟数据。
raw_rt = pd.read_excel(RT_PATH, header=None)
tags = [str(v) for v in raw_rt.iloc[1]]
tag_index = {}
for i, tag in enumerate(tags):
    if tag != "nan" and tag not in tag_index:
        tag_index[tag] = i

USE_TAGS = [
    "131FT_0104.PV", "131FT_0107.PV", "131FE_0501.PV",
    "131FT_0201.PV", "131FT_0204.PV",
    "131LT_0201.PV", "131LT_0203.PV",
    "131TT_0201.PV", "131TT_0202.PV", "131TT_0203.PV", "131TT_0204.PV",
    "131TT_0206.PV", "131TT_0207.PV", "131TT_0208.PV", "131TT_0209.PV",
    "131PT_0202.PV", "131PT_0205.PV",
    "AT_0201O2.PV", "AT_0201CO2.PV", "AT_0202O2.PV", "AT_0202CO2.PV",
]
missing_tags = [t for t in USE_TAGS if t not in tag_index]
if missing_tags:
    raise KeyError(f"DCS 文件缺少位号：{missing_tags}")

rt = pd.DataFrame({"时间": pd.to_datetime(raw_rt.iloc[3:, 1].reset_index(drop=True), errors="coerce")})
for tag in USE_TAGS:
    rt[tag] = pd.to_numeric(raw_rt.iloc[3:, tag_index[tag]], errors="coerce").reset_index(drop=True)
rt = rt.dropna(subset=["时间"]).sort_values("时间").reset_index(drop=True)
rt["Q_hyd"] = rt["131FT_0104.PV"] + rt["131FT_0107.PV"]

print(f"化验数据：{ana['时间'].min()} ～ {ana['时间'].max()}，{len(ana):,} 行")
print(f"DCS数据：{rt['时间'].min()} ～ {rt['时间'].max()}，{len(rt):,} 行")
"""))

cells.append(nbf.v4.new_markdown_cell(r"""## 2. 数据完整性与准稳态筛选

同一时刻的溶解槽、一反、二反样品不是同一物料团。只有在入口和操作条件已持续稳定时，才可把同时取样近似为稳态进出口。这里采用透明、可修改的筛选条件：

- 每小时至少有 8 个五分钟点；
- 小时内总液相流量 CV ≤ 5%；温度极差 ≤ 2°C；液位极差 ≤ 5 个百分点；
- 当前及前两小时的小时均值：流量极差/中位数 ≤ 10%，温度极差 ≤ 2°C，液位极差 ≤ 5 个百分点。

这些规则只能排除明显动态工况，不能替代停留时间分布试验。
"""))

cells.append(nbf.v4.new_code_cell(r"""rti = rt.set_index("时间")
proc_h = rti.resample("1h").mean(numeric_only=True)
cnt_h = rti["Q_hyd"].resample("1h").count()
q_cv_h = rti["Q_hyd"].resample("1h").std() / rti["Q_hyd"].resample("1h").mean()
t_range_h = rti["131TT_0201.PV"].resample("1h").max() - rti["131TT_0201.PV"].resample("1h").min()
l_range_h = rti["131LT_0201.PV"].resample("1h").max() - rti["131LT_0201.PV"].resample("1h").min()

q3_max = proc_h["Q_hyd"].rolling(3, min_periods=3).max()
q3_min = proc_h["Q_hyd"].rolling(3, min_periods=3).min()
q3_med = proc_h["Q_hyd"].rolling(3, min_periods=3).median()
t3_span = proc_h["131TT_0201.PV"].rolling(3, min_periods=3).max() - proc_h["131TT_0201.PV"].rolling(3, min_periods=3).min()
l3_span = proc_h["131LT_0201.PV"].rolling(3, min_periods=3).max() - proc_h["131LT_0201.PV"].rolling(3, min_periods=3).min()

proc_h["steady_dcs"] = (
    (cnt_h >= 8) & (q_cv_h <= 0.05) & (t_range_h <= 2.0) & (l_range_h <= 5.0)
    & (((q3_max - q3_min) / q3_med) <= 0.10) & (t3_span <= 2.0) & (l3_span <= 5.0)
).fillna(False)

quality = pd.DataFrame({
    "非空数量": ana.drop(columns="时间").notna().sum(),
    "非空比例": ana.drop(columns="时间").notna().mean(),
}).sort_values("非空数量", ascending=False)
display(quality.round(3))
print(f"DCS小时数：{len(proc_h):,}；满足准稳态规则：{proc_h['steady_dcs'].sum():,} ({proc_h['steady_dcs'].mean():.1%})")
"""))

cells.append(nbf.v4.new_markdown_cell(r"""## 3. 一级反应器：混合入口敏感性分析

对于每个 $\alpha$，先计算 $C_{mix}$，再计算仅在准稳态近似下成立的表观一级 CSTR 指标：

$$X_1=\frac{C_{mix}-C_1}{C_{mix}},\qquad
k_{app,1}=\frac{X_1}{(1-X_1)\tau_1},\qquad
\tau_1=\frac{V_1}{Q_d+Q_c}$$

若二反活性炭浓度 `AC-2` 能代表系统催化剂浓度，则暂以 $k_{app,1}/AC$ 作为“单位浓度表观活性”。它仍包含氧传质、混合和测量误差，不等于本征动力学常数。
"""))

cells.append(nbf.v4.new_code_cell(r"""chem_cols = ["时间", "双甘膦溶解槽双甘膦", "一反双甘膦", "二反双甘膦", "二反活性炭"]
kin = ana[chem_cols].rename(columns={
    "双甘膦溶解槽双甘膦": "C0",
    "一反双甘膦": "C1",
    "二反双甘膦": "C2",
    "二反活性炭": "AC",
}).dropna(subset=["C0", "C1", "C2"]).copy()
kin = kin[kin["C0"] > 0.5]
kin["_hour"] = kin["时间"].dt.floor("h")
kin = kin.merge(proc_h, left_on="_hour", right_index=True, how="inner")
kin = kin.rename(columns={
    "131FT_0104.PV": "Q_direct", "131FT_0107.PV": "Q_cat",
    "131FE_0501.PV": "Q_out", "131LT_0201.PV": "level1",
    "131LT_0203.PV": "level2", "131TT_0201.PV": "T1",
    "131TT_0206.PV": "T2", "131FT_0201.PV": "O2_in1",
    "AT_0201O2.PV": "O2_tail1", "AT_0201CO2.PV": "CO2_tail1",
})
kin = kin[(kin["Q_direct"] > 0.02) & (kin["Q_cat"] >= 0) & (kin["level1"] > 1)].copy()
kin["Q_total"] = kin["Q_direct"] + kin["Q_cat"]
kin["V1"] = level_to_volume(kin["level1"])
kin["tau1_h"] = kin["V1"] / kin["Q_total"]

ALPHAS = [0.00, 0.25, 0.50, 0.75, 1.00]
for alpha in ALPHAS:
    suffix = f"{alpha:.2f}"
    kin[f"Ccat_{suffix}"] = alpha * kin["C0"] + (1-alpha) * kin["C2"]
    kin[f"Cmix_{suffix}"] = (
        kin["Q_direct"] * kin["C0"] + kin["Q_cat"] * kin[f"Ccat_{suffix}"]
    ) / kin["Q_total"]
    x = (kin[f"Cmix_{suffix}"] - kin["C1"]) / kin[f"Cmix_{suffix}"]
    kin[f"X1_{suffix}"] = x.where((x > 0.02) & (x < 0.98))
    kin[f"kapp1_{suffix}"] = kin[f"X1_{suffix}"] / ((1-kin[f"X1_{suffix}"]) * kin["tau1_h"])
    kin[f"aspec_{suffix}"] = (kin[f"kapp1_{suffix}"] / kin["AC"]).where(kin["AC"] > 0)

# 二反可独立使用一反出口作为入口，但也只在准稳态时解释。
kin["V2"] = level_to_volume(kin["level2"])
kin["tau2_h"] = kin["V2"] / kin["Q_out"]
x2 = (kin["C1"] - kin["C2"]) / kin["C1"]
kin["X2"] = x2.where((x2 > 0.02) & (x2 < 0.98))
kin["kapp2"] = kin["X2"] / ((1-kin["X2"]) * kin["tau2_h"])

steady = kin[kin["steady_dcs"]].copy()
rows = []
for alpha in ALPHAS:
    s = f"{alpha:.2f}"
    valid = steady[f"kapp1_{s}"].dropna()
    rows.append({
        "alpha": alpha,
        "有效准稳态样本": len(valid),
        "Cmix中位(wt%)": steady.loc[valid.index, f"Cmix_{s}"].median(),
        "X1中位": steady.loc[valid.index, f"X1_{s}"].median(),
        "k_app中位(1/h)": valid.median(),
        "k_app/AC中位": steady.loc[valid.index, f"aspec_{s}"].median(),
    })
sensitivity = pd.DataFrame(rows).set_index("alpha")
display(sensitivity.round(3))
print(f"化验-DCS匹配样本：{len(kin)}；其中准稳态样本：{len(steady)}")
print("alpha 未实测前，不应从表中挑选单一 k 值作为装置结论。")
"""))

cells.append(nbf.v4.new_code_cell(r"""fig, axes = plt.subplots(1, 2, figsize=(13, 4.8))
axes[0].plot(sensitivity.index, sensitivity["X1中位"] * 100, "-o", color="#2a78d6")
axes[0].set(xlabel="催化剂浆料中新鲜料液比例 alpha", ylabel="一级表观转化率中位 (%)",
            title="缺失的浆料组成对转化率的影响")
axes[1].plot(sensitivity.index, sensitivity["k_app中位(1/h)"], "-o", color="#d03b3b", label="k_app")
axes[1].plot(sensitivity.index, sensitivity["k_app/AC中位"], "-s", color="#eda100", label="k_app / AC")
axes[1].set(xlabel="催化剂浆料中新鲜料液比例 alpha", ylabel="表观指标",
            title="绝对速率与单位催化剂指标的敏感性")
axes[1].legend()
for ax in axes:
    ax.grid(alpha=.3)
plt.tight_layout()
plt.show()
"""))

cells.append(nbf.v4.new_markdown_cell(r"""## 4. 催化剂趋势：同时展示所有入口组成假设

下图只比较趋势，不给出“已失活多少”或“还剩多少天”的结论。为降低工况变化影响，优先使用准稳态且一级上部温度在 98～104°C 的样本；如果有效样本过少，代码会明确回退并打印提示。
"""))

cells.append(nbf.v4.new_code_cell(r"""trend_mask = kin["steady_dcs"] & kin["T1"].between(98, 104)
if trend_mask.sum() < 40:
    print(f"温度带内准稳态样本仅 {trend_mask.sum()} 个，回退为全部准稳态样本。")
    trend_mask = kin["steady_dcs"]
if trend_mask.sum() < 30:
    print(f"准稳态样本仅 {trend_mask.sum()} 个，趋势仅作探索性展示。")

act_daily = pd.DataFrame()
for alpha in ALPHAS:
    s = f"{alpha:.2f}"
    ser = kin.loc[trend_mask, ["时间", f"aspec_{s}"]].dropna().set_index("时间")[f"aspec_{s}"]
    day = ser.resample("1D").median()
    baseline = day.dropna().iloc[:21].median()
    act_daily[f"alpha={alpha:.2f}"] = day / baseline if pd.notna(baseline) and baseline > 0 else np.nan

act_roll = act_daily.rolling("14D", min_periods=5).median()
monthly_rel = act_daily.resample("MS").median()
display(monthly_rel.round(3))

fig, ax = plt.subplots(figsize=(13, 5))
for c in act_roll.columns:
    ax.plot(act_roll.index, act_roll[c], lw=1.8, label=c)
ax.axhline(1, ls="--", color="#777", lw=1, label="各情景自身基线")
ax.set(ylabel="单位催化剂表观活性（相对值）", xlabel="时间",
       title="14日滚动中位：结果对催化剂浆料组成假设的敏感性")
ax.grid(alpha=.3)
ax.legend(ncol=3, fontsize=8)
plt.tight_layout()
plt.show()
"""))

cells.append(nbf.v4.new_markdown_cell(r"""## 5. CSTR 假设检查：轴向温度梯度

若反应塔完全混合，各高度温度应接近。显著轴向温差提示反应/传热存在空间分布，此时单一 CSTR 的 $k$ 只是拟合参数。二反尤其应考虑多釜串联或轴向分段模型。
"""))

cells.append(nbf.v4.new_code_cell(r"""t1_cols = ["131TT_0201.PV", "131TT_0202.PV", "131TT_0203.PV", "131TT_0204.PV"]
t2_cols = ["131TT_0206.PV", "131TT_0207.PV", "131TT_0208.PV", "131TT_0209.PV"]
proc_h["T_span_R1"] = proc_h[t1_cols].max(axis=1) - proc_h[t1_cols].min(axis=1)
proc_h["T_span_R2"] = proc_h[t2_cols].max(axis=1) - proc_h[t2_cols].min(axis=1)

temp_summary = pd.DataFrame({
    "中位温差(°C)": [proc_h["T_span_R1"].median(), proc_h["T_span_R2"].median()],
    "P90温差(°C)": [proc_h["T_span_R1"].quantile(.90), proc_h["T_span_R2"].quantile(.90)],
    "最大温差(°C)": [proc_h["T_span_R1"].max(), proc_h["T_span_R2"].max()],
}, index=["一级反应器", "二级反应器"])
display(temp_summary.round(2))

fig, ax = plt.subplots(figsize=(12, 4.5))
ax.plot(proc_h.index, proc_h["T_span_R1"], lw=.8, label="一反轴向温差")
ax.plot(proc_h.index, proc_h["T_span_R2"], lw=.8, label="二反轴向温差")
ax.set(ylabel="同小时各温度点极差 (°C)", xlabel="时间", title="反应塔轴向温度梯度")
ax.grid(alpha=.3)
ax.legend()
plt.tight_layout()
plt.show()
"""))

cells.append(nbf.v4.new_markdown_cell(r"""## 6. 尾气 O₂：只作为过程信号，不直接等同催化剂活性

尾气 O₂ 同时受进气量、原料负荷、压力、气液传质和反应速率影响。低波动系数不代表它就是可靠的活性代理。这里仅与中间情景（$\alpha=0.5$）作描述性对照，不把相关性解释为因果关系。
"""))

cells.append(nbf.v4.new_code_cell(r"""mid_col = "alpha=0.50"
o2_daily = rti[["131FT_0201.PV", "AT_0201O2.PV", "AT_0201CO2.PV"]].resample("1D").median()
o2_join = o2_daily.join(act_daily[mid_col].rename("a_spec_rel")).dropna()
print("描述性相关（未控制自相关和混杂）：")
print(o2_join.corr()["a_spec_rel"].round(3))

fig, axes = plt.subplots(3, 1, figsize=(13, 8), sharex=True)
axes[0].plot(o2_daily.index, o2_daily["131FT_0201.PV"], color="#4a3aa7")
axes[0].set_ylabel("一反 O2 进气")
axes[1].plot(o2_daily.index, o2_daily["AT_0201O2.PV"], color="#eb6834")
axes[1].set_ylabel("一反尾气 O2 (%)")
axes[2].plot(act_roll.index, act_roll[mid_col], color="#137a54")
axes[2].set_ylabel("相对表观活性\n(alpha=0.5)")
axes[2].set_xlabel("时间")
for ax in axes:
    ax.grid(alpha=.3)
fig.suptitle("O2 操作量、尾气组成与表观活性对照（仅描述）")
plt.tight_layout()
plt.show()
"""))

cells.append(nbf.v4.new_markdown_cell(r"""## 7. 草甘膦收率：总量与净生成量分开

正式收率应使用进出口摩尔流量和各自密度。当前仅有浓度，因此只能做筛查指标：

- **出口总量口径**：把二反出口全部 PMG 都算作产品，会包含进料中已经存在的 PMG；
- **净生成口径**：扣除溶解槽已有 PMG，但可配对的进料 PMG 样本很少。
"""))

cells.append(nbf.v4.new_code_cell(r"""gross = ana[["时间", "双甘膦溶解槽双甘膦", "二反双甘膦", "二反草甘膦"]].rename(columns={
    "双甘膦溶解槽双甘膦": "PMIDA_in", "二反双甘膦": "PMIDA_out", "二反草甘膦": "PMG_out"
}).dropna()
gross = gross[gross["PMIDA_in"] > 0.5].copy()
gross["gross_yield"] = (gross["PMG_out"] / MW_PMG) / (gross["PMIDA_in"] / MW_PMIDA)
gross["gross_selectivity"] = (gross["PMG_out"] / MW_PMG) / ((gross["PMIDA_in"]-gross["PMIDA_out"]) / MW_PMIDA)

net = ana[["时间", "双甘膦溶解槽双甘膦", "双甘膦溶解槽草甘膦", "二反双甘膦", "二反草甘膦"]].rename(columns={
    "双甘膦溶解槽双甘膦": "PMIDA_in", "双甘膦溶解槽草甘膦": "PMG_in",
    "二反双甘膦": "PMIDA_out", "二反草甘膦": "PMG_out"
}).dropna()
net = net[(net["PMIDA_in"] > 0.5) & (net["PMG_out"] >= net["PMG_in"])].copy()
net["net_yield_screen"] = ((net["PMG_out"]-net["PMG_in"]) / MW_PMG) / (net["PMIDA_in"] / MW_PMIDA)
net["net_selectivity_screen"] = ((net["PMG_out"]-net["PMG_in"]) / MW_PMG) / ((net["PMIDA_in"]-net["PMIDA_out"]) / MW_PMIDA)

yield_summary = pd.DataFrame({
    "样本数": [len(gross), len(net)],
    "收率中位": [gross["gross_yield"].median(), net["net_yield_screen"].median()],
    "选择性中位": [gross["gross_selectivity"].median(), net["net_selectivity_screen"].median()],
}, index=["出口总量浓度口径", "扣除进料PMG的净生成筛查"])
display(yield_summary.round(3))
print("正式收率仍需补充：催化剂浆料入口组成、净产品流量、进出口密度及动态时间对齐。")
"""))

cells.append(nbf.v4.new_markdown_cell(r"""## 8. 加剂事件：仅作描述性检查

下面日期和数量沿用旧笔记本中的手工记录，附件中没有加剂台账可以验证。比较使用未跨事件平滑的日中位，并避开事件日前后各1天；只有两个事件，不能估计“每 kg 带来多少活性回升”。
"""))

cells.append(nbf.v4.new_code_cell(r"""CAT_ADDS = [("2026-06-19", 175), ("2026-07-15", 125)]  # 必须与现场台账核对
event_rows = []
for date, kg in CAT_ADDS:
    event = pd.Timestamp(date)
    for col in act_daily.columns:
        pre = act_daily.loc[(act_daily.index >= event-pd.Timedelta("14D")) & (act_daily.index <= event-pd.Timedelta("2D")), col].dropna()
        post = act_daily.loc[(act_daily.index >= event+pd.Timedelta("2D")) & (act_daily.index <= event+pd.Timedelta("14D")), col].dropna()
        event_rows.append({
            "日期": date, "kg": kg, "情景": col,
            "前样本天": len(pre), "后样本天": len(post),
            "前中位": pre.median(), "后中位": post.median(),
            "可比较": len(pre) >= 3 and len(post) >= 3,
            "相对变化": post.median()/pre.median()-1
                if len(pre) >= 3 and len(post) >= 3 and pre.median() else np.nan,
        })
event_table = pd.DataFrame(event_rows)
display(event_table.round(3))
if not event_table["可比较"].any():
    print("准稳态有效样本不足：两个事件均无法进行可靠的前后比较。")
print("这些变化同时包含负荷、温度、氧量、过滤回用和原料组成变化，不能解释为加剂的因果效果。")
"""))

cells.append(nbf.v4.new_markdown_cell(r"""## 9. 结论与下一步测量

本次校正后的结论是“**当前数据不足以唯一识别催化剂本征活性**”，而不是预设催化剂已经失活或加剂无效。

要把敏感性范围收敛成可用于决策的活性指标，优先补充以下数据：

1. `131V0106/0107 → 131R0201` 催化剂浆料的 PMIDA、PMG、活性炭浓度和密度；至少每班一组。
2. 进入催化剂分散罐的新鲜原料液流量（流程图中的 `131FT_0106` 等）及回收湿炭夹带液量。
3. 净产品/排放流量、回流量和各物流密度，用于建立跨过滤器的完整质量衡算。
4. 加剂、排炭、换剂、过滤器切换和异常工况台账。
5. 一次受控阶跃试验或停留时间分布试验，用于确认两塔的动态延迟与混合模型。

在这些数据补齐前，建议把本笔记本的输出作为数据质量和假设敏感性报告，不用于自动补加或换剂。
"""))

cells.append(nbf.v4.new_code_cell(r"""print("自动核对摘要")
print("- 一级入口流量中位：直供 %.3f m³/h，催化剂浆料 %.3f m³/h，浆料占液相入口 %.1f%%" % (
    kin["Q_direct"].median(), kin["Q_cat"].median(),
    100 * (kin["Q_cat"] / kin["Q_total"]).median()))
print("- alpha=0→1 时，一级 k_app 中位范围：%.3f ～ %.3f 1/h" % (
    sensitivity["k_app中位(1/h)"].min(), sensitivity["k_app中位(1/h)"].max()))
print("- 一反/二反轴向温差中位：%.2f / %.2f °C" % (
    temp_summary.loc["一级反应器", "中位温差(°C)"], temp_summary.loc["二级反应器", "中位温差(°C)"]))
print("- 进料PMG可配对样本：%d；未扣进料的样本：%d" % (len(net), len(gross)))
print("- 结论：先测催化剂浆料组成，再报告绝对活性或加剂量。")
"""))

nb.cells = cells
nbf.write(nb, TARGET)
print(f"已生成：{TARGET}")
print(f"原版本备份：{BACKUP}")

from pathlib import Path

import nbformat as nbf


ROOT = Path(__file__).resolve().parent
TARGET = ROOT / "glyphostate_catalyst_LH_NONEXP.ipynb"

nb = nbf.v4.new_notebook()
nb.metadata = {
    "kernelspec": {
        "display_name": "Python 3 (ipykernel)",
        "language": "python",
        "name": "python3",
    },
    "language_info": {"name": "python", "version": "3"},
}

cells = []

cells.append(nbf.v4.new_markdown_cell(r"""# Pt/C 催化剂：L–H 机理校正与非指数失活分析

## 本版本解决的问题

本版本把两个概念明确分开：

1. **反应动力学的温度项**：固定采用实验室给出的 Langmuir–Hinshelwood（L–H）参数，其中 Arrhenius 指数项必须保留；
2. **催化剂随使用过程的状态变化**：不预设 $a=\exp(-kt)$，而用分段等距回归（单调、非参数、非指数）估计补加事件之间的活性轨迹。

主分析选用二级反应器，因为一反出口和二反出口均有化验数据，可以避开一级反应器催化剂浆料入口 PMIDA/PMG 组成未知的问题。

$$
-r_{\mathrm{PMIDA}}
=a(z)\frac{m k'_r(T)K_1(T)C_{\mathrm{PMIDA}}C_{\mathrm O_2}^{0.5}}
{1+K_1(T)C_{\mathrm{PMIDA}}+K_2(T)C_{\mathrm{PMG}}}
$$

其中 $a(z)$ 是相对催化剂状态，$z$ 优先使用有数据覆盖的累计 PMIDA 进料负荷代理量。

> 重要边界：现场没有溶解氧和浆液密度。本版本使用“尾气氧分压代理量”和可修改的名义密度，因此输出是**机理校正后的相对活性指标**，不是绝对本征速率常数。
"""))

cells.append(nbf.v4.new_code_cell(r"""from pathlib import Path
import zipfile
import warnings

import numpy as np
import pandas as pd
import matplotlib.pyplot as plt
from matplotlib import font_manager
from sklearn.isotonic import IsotonicRegression
from sklearn.linear_model import LinearRegression
from sklearn.metrics import mean_absolute_error

ROOT = Path.cwd()
RT_PATH = ROOT / "实时数据-已分类v2.xlsx"
ANA_PATH = ROOT / "草甘膦中试氧化工序取样分析数据-已整理v2.xlsx"

for p in [RT_PATH, ANA_PATH]:
    if not p.exists():
        raise FileNotFoundError(f"缺少输入文件：{p}")

font_candidates = [
    Path("/System/Library/Fonts/Hiragino Sans GB.ttc"),
    Path("/System/Library/Fonts/STHeiti Medium.ttc"),
    Path("/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc"),
    Path("C:/Windows/Fonts/msyh.ttc"),
]
for font_file in font_candidates:
    if font_file.exists():
        font_manager.fontManager.addfont(str(font_file))
        font_name = font_manager.FontProperties(fname=str(font_file)).get_name()
        plt.rcParams["font.sans-serif"] = [font_name, "DejaVu Sans"]
        break
plt.rcParams["axes.unicode_minus"] = False
plt.rcParams["figure.figsize"] = (12, 5)

# 化学与设备常数。RHO_SLURRY 仅为名义值，后文会做敏感性分析。
MW_PMIDA = 227.13       # g/mol，游离酸口径
MW_PMG = 169.07         # g/mol，游离酸口径
RHO_SLURRY = 1.05       # kg/L，待现场密度实测替换
P_ATM_MPA = 0.101325
A_SECT = np.pi / 4 * 0.6**2

# 手工事件必须与现场台账核对；事件只用于允许状态跳变，不用于估计每 kg 效果。
CATALYST_EVENTS = [
    (pd.Timestamp("2026-06-19"), 175),
    (pd.Timestamp("2026-07-15"), 125),
]

def level_to_volume(level_pct):
    # 沿用现场液位—体积标定，返回 m3。
    return 1.41 + A_SECT * 2.5 * level_pct / 100.0

def lh_parameters(temp_c):
    # 实验室给出的 L–H 参数；温度输入 °C。
    temp_k = np.asarray(temp_c, dtype=float) + 273.15
    k_r = 1.09e5 * np.exp(-3416.81 / temp_k)
    k1 = 2.25e4 * np.exp(-2175.85 / temp_k)
    k2 = 8.85e3 * np.exp(-2233.58 / temp_k)
    return k_r, k1, k2

print(f"工作目录：{ROOT}")
print(f"名义浆液密度：{RHO_SLURRY:.2f} kg/L（将做敏感性分析）")
print("催化剂事件：", [(str(d.date()), kg) for d, kg in CATALYST_EVENTS])
"""))

cells.append(nbf.v4.new_markdown_cell(r"""## 1. 读取数据与字段审计

分析表包含外部链接公式的缓存值。程序读取这些缓存值，但会记录外链风险；正式归档时应另存为无外链值文件。
"""))

cells.append(nbf.v4.new_code_cell(r"""with zipfile.ZipFile(ANA_PATH) as zf:
    formula_count = zf.read("xl/worksheets/sheet1.xml").count(b"<f")
    has_external_link = any(name.startswith("xl/externalLinks/") for name in zf.namelist())

raw_ana = pd.read_excel(ANA_PATH, sheet_name="Plan1")
ana = raw_ana.iloc[2:].rename(columns={"Unnamed: 0": "时间"}).reset_index(drop=True)
ana["时间"] = pd.to_datetime(ana["时间"], errors="coerce")
for c in ana.columns:
    if c != "时间":
        ana[c] = pd.to_numeric(ana[c], errors="coerce")
ana = ana.dropna(subset=["时间"]).sort_values("时间").reset_index(drop=True)

raw_rt = pd.read_excel(RT_PATH, header=None)
tags = [str(v) for v in raw_rt.iloc[1]]
tag_index = {}
for i, tag in enumerate(tags):
    if tag != "nan" and tag not in tag_index:
        tag_index[tag] = i

USE_TAGS = [
    "131FT_0104.PV", "131FE_0501.PV", "131LT_0203.PV",
    "131TT_0206.PV", "131TT_0207.PV", "131TT_0208.PV", "131TT_0209.PV",
    "131PT_0205.PV", "AT_0202O2.PV", "131FT_0204.PV",
]
missing_tags = [t for t in USE_TAGS if t not in tag_index]
if missing_tags:
    raise KeyError(f"DCS 文件缺少位号：{missing_tags}")

rt = pd.DataFrame({"时间": pd.to_datetime(raw_rt.iloc[3:, 1].reset_index(drop=True), errors="coerce")})
for tag in USE_TAGS:
    rt[tag] = pd.to_numeric(raw_rt.iloc[3:, tag_index[tag]], errors="coerce").reset_index(drop=True)
rt = rt.dropna(subset=["时间"]).sort_values("时间").reset_index(drop=True)
rt["T2_mean_C"] = rt[[f"131TT_020{i}.PV" for i in [6, 7, 8, 9]]].mean(axis=1)

quality = pd.DataFrame({
    "非空数量": ana.drop(columns="时间").notna().sum(),
    "非空比例": ana.drop(columns="时间").notna().mean(),
}).sort_values("非空数量", ascending=False)

print(f"化验：{ana['时间'].min()} ～ {ana['时间'].max()}，{len(ana):,} 行")
print(f"DCS：{rt['时间'].min()} ～ {rt['时间'].max()}，{len(rt):,} 行")
print(f"分析表公式缓存单元格：{formula_count:,}；存在外部链接：{has_external_link}")
display(quality.loc[["一反双甘膦", "一反草甘膦", "二反双甘膦", "二反草甘膦", "二反活性炭"]].round(3))
"""))

cells.append(nbf.v4.new_markdown_cell(r"""## 2. DCS 小时化与数据质量分级

出口流量计小时内波动明显，若机械套用旧版 `CV≤5%`，二反可用样本几乎全部被剔除。因此本版本不把“流量非常平稳”等同于“数据有效”，而是保留连续质量字段并分级：

- **A级**：每小时至少 8 个点、出口流量 CV≤20%、平均温度极差≤2°C、液位极差≤5%；
- **B级**：每小时至少 8 个点、出口流量 CV≤50%、平均温度极差≤3°C、液位极差≤10%；
- **C级**：DCS 字段齐全但波动超过上述范围。

主趋势优先使用 A 级；若 A 级少于 15 个，程序明确回退到 A+B 级并给出警告，不会静默改变口径。
"""))

cells.append(nbf.v4.new_code_cell(r"""rti = rt.set_index("时间")
proc_h = rti.resample("1h").mean(numeric_only=True)
proc_h["n_points"] = rti["131FE_0501.PV"].resample("1h").count()
proc_h["Qout_cv"] = (
    rti["131FE_0501.PV"].resample("1h").std()
    / rti["131FE_0501.PV"].resample("1h").mean()
)
proc_h["T2_hour_range_C"] = (
    rti["T2_mean_C"].resample("1h").max()
    - rti["T2_mean_C"].resample("1h").min()
)
proc_h["level2_hour_range_pct"] = (
    rti["131LT_0203.PV"].resample("1h").max()
    - rti["131LT_0203.PV"].resample("1h").min()
)

grade_a = (
    (proc_h["n_points"] >= 8)
    & (proc_h["Qout_cv"] <= 0.20)
    & (proc_h["T2_hour_range_C"] <= 2.0)
    & (proc_h["level2_hour_range_pct"] <= 5.0)
)
grade_b = (
    (proc_h["n_points"] >= 8)
    & (proc_h["Qout_cv"] <= 0.50)
    & (proc_h["T2_hour_range_C"] <= 3.0)
    & (proc_h["level2_hour_range_pct"] <= 10.0)
)
proc_h["data_grade"] = np.select([grade_a, grade_b], ["A", "B"], default="C")

display(pd.DataFrame({
    "小时数": proc_h["data_grade"].value_counts(),
    "比例": proc_h["data_grade"].value_counts(normalize=True),
}).round(3))
display(proc_h[["Qout_cv", "T2_hour_range_C", "level2_hour_range_pct"]].describe(
    percentiles=[.1, .25, .5, .75, .9, .95]
).round(3))
"""))

cells.append(nbf.v4.new_markdown_cell(r"""## 3. 温度参数核验

温度指数项属于实验室动力学，不能因为失活曲线不采用指数形式而删除。下面直接检查装置常见温度区间内三个参数的变化幅度。
"""))

cells.append(nbf.v4.new_code_cell(r"""temperature_check = pd.DataFrame({"温度_C": [95, 98, 100, 102, 104, 105]})
temperature_check[["k_r_prime", "K1", "K2"]] = np.column_stack(
    lh_parameters(temperature_check["温度_C"])
)
display(temperature_check.set_index("温度_C").round(4))
print("95→105°C 的 k_r_prime 相对变化：%.1f%%" % (
    100 * (temperature_check["k_r_prime"].iloc[-1] / temperature_check["k_r_prime"].iloc[0] - 1)
))
"""))

cells.append(nbf.v4.new_markdown_cell(r"""## 4. 构造二反观测速率与 L–H 相对活性

采用以下透明换算：

$$C\;(\mathrm{mol/L})=\frac{10\rho\,w}{MW}$$

其中 $w$ 是化验 wt%，$\rho$ 是 kg/L。二反观测体积速率为：

$$r_{obs}=\frac{Q_{out}}{V_2}(C_{PMIDA,1}-C_{PMIDA,2})$$

由于缺少溶解氧，使用尾气氧分压：

$$p_{O_2}^{proxy}=(P_{gauge}+P_{atm})y_{O_2}$$

其平方根代替 $C_{O_2}^{0.5}$。未知 Henry 系数和整体比例通过基准期归一化消去，但温度相关的溶解度变化仍是剩余偏差来源。
"""))

cells.append(nbf.v4.new_code_cell(r"""chem = ana[[
    "时间", "双甘膦溶解槽双甘膦",
    "一反双甘膦", "一反草甘膦", "二反双甘膦", "二反草甘膦", "二反活性炭",
]].rename(columns={
    "双甘膦溶解槽双甘膦": "PMIDA0_wt",
    "一反双甘膦": "PMIDA1_wt", "一反草甘膦": "PMG1_wt",
    "二反双甘膦": "PMIDA2_wt", "二反草甘膦": "PMG2_wt",
    "二反活性炭": "AC_wt",
}).copy()

required_chem = ["PMIDA1_wt", "PMG1_wt", "PMIDA2_wt", "AC_wt"]
model = chem.dropna(subset=required_chem).copy()
model = model[
    (model["PMIDA1_wt"] > 0.10)
    & (model["PMIDA2_wt"] >= 0)
    & (model["PMIDA1_wt"] > model["PMIDA2_wt"])
    & model["AC_wt"].between(0.5, 10)
].copy()
model["_hour"] = model["时间"].dt.floor("h")
model = model.merge(proc_h, left_on="_hour", right_index=True, how="inner", validate="many_to_one")

model = model.rename(columns={
    "131FE_0501.PV": "Qout_m3h",
    "131LT_0203.PV": "level2_pct",
    "131TT_0206.PV": "T2_bottom_C",
    "131PT_0205.PV": "P2_gauge_MPa",
    "AT_0202O2.PV": "O2_tail_pct",
    "131FT_0204.PV": "O2_feed2_flow",
})

required_dcs = ["Qout_m3h", "level2_pct", "T2_mean_C", "T2_bottom_C", "P2_gauge_MPa", "O2_tail_pct"]
model = model.dropna(subset=required_dcs).copy()
model = model[
    (model["Qout_m3h"] > 0.2)
    & model["level2_pct"].between(1, 100)
    & model["T2_mean_C"].between(80, 130)
    & model["P2_gauge_MPa"].between(0, 2)
    & model["O2_tail_pct"].between(1, 100)
].copy()

def calculate_lh_activity(frame, density, temp_col="T2_mean_C"):
    out = frame.copy()
    out["C_PMIDA1_molL"] = 10 * density * out["PMIDA1_wt"] / MW_PMIDA
    out["C_PMIDA2_molL"] = 10 * density * out["PMIDA2_wt"] / MW_PMIDA
    out["C_PMG1_molL"] = 10 * density * out["PMG1_wt"] / MW_PMG
    out["m_cat_gL"] = 10 * density * out["AC_wt"]
    out["V2_m3"] = level_to_volume(out["level2_pct"])
    out["tau2_h"] = out["V2_m3"] / out["Qout_m3h"]
    out["r_obs_molLh"] = (
        out["Qout_m3h"] / out["V2_m3"]
        * (out["C_PMIDA1_molL"] - out["C_PMIDA2_molL"])
    )
    out["pO2_proxy_MPa"] = (out["P2_gauge_MPa"] + P_ATM_MPA) * out["O2_tail_pct"] / 100
    out["k_r_prime"], out["K1"], out["K2"] = lh_parameters(out[temp_col])
    out["lh_phi"] = (
        out["k_r_prime"] * out["K1"] * out["C_PMIDA1_molL"]
        * np.sqrt(out["pO2_proxy_MPa"])
        / (1 + out["K1"] * out["C_PMIDA1_molL"] + out["K2"] * out["C_PMG1_molL"])
    )
    out["activity_raw"] = out["r_obs_molLh"] / (out["m_cat_gL"] * out["lh_phi"])
    return out

model = calculate_lh_activity(model, RHO_SLURRY)
model = model.replace([np.inf, -np.inf], np.nan).dropna(subset=["activity_raw"])
model = model[model["activity_raw"] > 0].sort_values("时间").reset_index(drop=True)

baseline_mask = model["时间"].between("2026-04-01", "2026-05-31 23:59:59")
baseline = model.loc[baseline_mask, "activity_raw"].median()
if not np.isfinite(baseline) or baseline <= 0 or baseline_mask.sum() < 10:
    baseline = model.iloc[:min(21, len(model))]["activity_raw"].median()
    warnings.warn("4–5月基准样本不足，改用前21个有效样本的中位数。")
model["activity_rel"] = model["activity_raw"] / baseline

print(f"化验、DCS和物理范围均有效：{len(model)} 个样本")
print("质量等级：")
display(model["data_grade"].value_counts().rename("样本数").to_frame())
print(f"4–5月基准样本：{baseline_mask.sum()}；activity_raw 基准中位：{baseline:.4e}")
display(model[[
    "PMIDA1_wt", "PMG1_wt", "PMIDA2_wt", "AC_wt", "T2_mean_C",
    "pO2_proxy_MPa", "tau2_h", "r_obs_molLh", "activity_rel"
]].describe(percentiles=[.1, .5, .9]).round(4))
"""))

cells.append(nbf.v4.new_markdown_cell(r"""## 5. 累计 PMIDA 处理负荷代理量

使用溶解槽 PMIDA 化验的最近邻值（最大允许间隔 12 h）与直供进料流量计算小时负荷。没有浓度覆盖的小时不外推，累计值只代表“有化验覆盖的累计负荷”，同时报告覆盖率。
"""))

cells.append(nbf.v4.new_code_cell(r"""c0 = chem[["时间", "PMIDA0_wt"]].dropna().sort_values("时间")
hourly_load = proc_h.reset_index().rename(columns={"时间": "hour"}).sort_values("hour")
hourly_load = pd.merge_asof(
    hourly_load,
    c0.rename(columns={"时间": "chem_time"}).sort_values("chem_time"),
    left_on="hour", right_on="chem_time", direction="nearest", tolerance=pd.Timedelta("12h"),
)
hourly_load["load_covered"] = hourly_load["PMIDA0_wt"].notna() & hourly_load["131FT_0104.PV"].notna()
hourly_load["PMIDA_feed_kg_h_proxy"] = (
    hourly_load["131FT_0104.PV"] * 10 * RHO_SLURRY * hourly_load["PMIDA0_wt"]
).where(hourly_load["load_covered"])
hourly_load["cum_PMIDA_kg_proxy"] = hourly_load["PMIDA_feed_kg_h_proxy"].fillna(0).cumsum()
hourly_load["load_coverage_to_date"] = hourly_load["load_covered"].expanding().mean()

model = pd.merge_asof(
    model.sort_values("时间"),
    hourly_load[["hour", "cum_PMIDA_kg_proxy", "load_coverage_to_date"]].sort_values("hour"),
    left_on="时间", right_on="hour", direction="backward", tolerance=pd.Timedelta("2h"),
)

coverage = hourly_load["load_covered"].mean()
print(f"全部 DCS 小时的 PMIDA 浓度覆盖率：{coverage:.1%}")
print("累计负荷仅累加有覆盖小时；不能解释为完整库存或完整生命周期负荷。")
"""))

cells.append(nbf.v4.new_markdown_cell(r"""## 6. 非指数状态轨迹

补加事件把数据分成若干运行段。每段分别使用 `IsotonicRegression(increasing=False)`：

- 不规定指数速率常数；
- 只施加“同一补加周期内状态不随累计负荷上升”的弱物理约束；
- 允许补加事件处发生跳变；
- 当数据不支持下降时，结果自然退化为平台，而不是强行拟合衰减。

指数模型仅作为诊断对照，不作为推荐状态方程。
"""))

cells.append(nbf.v4.new_code_cell(r"""event_dates = np.array([d.to_datetime64() for d, _ in CATALYST_EVENTS])
model["cycle_id"] = np.searchsorted(event_dates, model["时间"].values.astype("datetime64[ns]"), side="right")

preferred_grade = "A"
fit_mask = model["data_grade"].eq("A")
if fit_mask.sum() < 15:
    preferred_grade = "A+B"
    fit_mask = model["data_grade"].isin(["A", "B"])
    warnings.warn(f"A级样本仅 {model['data_grade'].eq('A').sum()} 个；非参数趋势回退到 A+B 级。")

model["activity_nonexp"] = np.nan
diagnostics = []

for cycle_id, idx in model.loc[fit_mask].groupby("cycle_id").groups.items():
    part = model.loc[idx].dropna(subset=["cum_PMIDA_kg_proxy", "activity_rel"]).sort_values("cum_PMIDA_kg_proxy")
    if len(part) < 4:
        diagnostics.append({"cycle_id": cycle_id, "n": len(part), "状态": "样本不足"})
        continue

    x = part["cum_PMIDA_kg_proxy"].to_numpy()
    x = (x - x.min()) / 1000.0
    y = part["activity_rel"].to_numpy()

    iso = IsotonicRegression(increasing=False, out_of_bounds="clip")
    y_iso = iso.fit_transform(x, y)
    model.loc[part.index, "activity_nonexp"] = y_iso

    # 指数诊断：log(a)=b0+b1*累计负荷。只用于比较，不用于最终状态输出。
    exp_model = LinearRegression().fit(x.reshape(-1, 1), np.log(y))
    y_exp = np.exp(exp_model.predict(x.reshape(-1, 1)))

    row = {
        "cycle_id": cycle_id,
        "n": len(part),
        "起始": part["时间"].min(),
        "结束": part["时间"].max(),
        "负荷跨度_1000kg": x.max() - x.min(),
        "非指数_MAE_样本内": mean_absolute_error(y, y_iso),
        "指数_MAE_样本内": mean_absolute_error(y, y_exp),
        "指数斜率_每1000kg": exp_model.coef_[0],
        "状态": "已拟合",
    }

    # 时间顺序后30%验证；非指数模型在已观测范围外保持训练末值。
    if len(part) >= 10:
        chronological = part.sort_values("时间")
        n_train = max(6, int(np.floor(len(chronological) * 0.70)))
        train, test = chronological.iloc[:n_train], chronological.iloc[n_train:]
        x0 = train["cum_PMIDA_kg_proxy"].min()
        xtr = ((train["cum_PMIDA_kg_proxy"] - x0) / 1000).to_numpy()
        xte = ((test["cum_PMIDA_kg_proxy"] - x0) / 1000).to_numpy()
        ytr, yte = train["activity_rel"].to_numpy(), test["activity_rel"].to_numpy()
        iso_cv = IsotonicRegression(increasing=False, out_of_bounds="clip").fit(xtr, ytr)
        exp_cv = LinearRegression().fit(xtr.reshape(-1, 1), np.log(ytr))
        row["非指数_MAE_后30pct"] = mean_absolute_error(yte, iso_cv.predict(xte))
        row["指数_MAE_后30pct"] = mean_absolute_error(
            yte, np.exp(exp_cv.predict(xte.reshape(-1, 1)))
        )
    diagnostics.append(row)

diagnostics = pd.DataFrame(diagnostics)
print(f"趋势拟合口径：{preferred_grade} 级，共 {fit_mask.sum()} 个样本")
display(diagnostics.round(4))
"""))

cells.append(nbf.v4.new_code_cell(r"""fig, axes = plt.subplots(2, 1, figsize=(13, 9))
colors = {"A": "#137a54", "B": "#e09b18", "C": "#999999"}
for grade, part in model.groupby("data_grade"):
    axes[0].scatter(part["时间"], part["activity_rel"], s=24, alpha=.75,
                    color=colors[grade], label=f"{grade}级")
fit_points = model.dropna(subset=["activity_nonexp"]).sort_values("时间")
for cycle_id, part in fit_points.groupby("cycle_id"):
    axes[0].plot(part["时间"], part["activity_nonexp"], color="#b2182b", lw=2.2,
                 label="分段非指数状态" if cycle_id == fit_points["cycle_id"].min() else None)
for date, kg in CATALYST_EVENTS:
    axes[0].axvline(date, color="#4c4c4c", ls="--", lw=1)
    axes[0].text(date, axes[0].get_ylim()[1], f" +{kg} kg", va="top", fontsize=8)
axes[0].axhline(1, color="#555", ls=":", lw=1, label="4–5月基准")
axes[0].set(title="L–H 机理校正后的相对活性（时间轴）", ylabel="相对活性")
axes[0].grid(alpha=.25)
axes[0].legend(ncol=5, fontsize=8)

for grade, part in model.groupby("data_grade"):
    axes[1].scatter(part["cum_PMIDA_kg_proxy"] / 1000, part["activity_rel"], s=24,
                    alpha=.75, color=colors[grade], label=f"{grade}级")
for cycle_id, part in fit_points.groupby("cycle_id"):
    part = part.sort_values("cum_PMIDA_kg_proxy")
    axes[1].plot(part["cum_PMIDA_kg_proxy"] / 1000, part["activity_nonexp"],
                 color="#b2182b", lw=2.2)
axes[1].axhline(1, color="#555", ls=":", lw=1)
axes[1].set(title="相对活性与有覆盖累计 PMIDA 负荷", xlabel="累计 PMIDA 负荷代理量 (1000 kg)",
            ylabel="相对活性")
axes[1].grid(alpha=.25)
plt.tight_layout()
plt.show()
"""))

cells.append(nbf.v4.new_markdown_cell(r"""## 7. 密度与温度测点敏感性

由于化验是 wt%、动力学浓度需要 mol/L，密度会同时影响底物、产物和催化剂质量浓度。程序对 0.95/1.05/1.15 kg/L 重算结果，并比较二反底部温度与四点平均温度两种口径。
"""))

cells.append(nbf.v4.new_code_cell(r"""sensitivity_rows = []
for density in [0.95, 1.05, 1.15]:
    for temp_col, temp_label in [("T2_mean_C", "四点平均"), ("T2_bottom_C", "底部温度")]:
        tmp = calculate_lh_activity(model, density, temp_col=temp_col)
        base_mask = tmp["时间"].between("2026-04-01", "2026-05-31 23:59:59")
        base = tmp.loc[base_mask, "activity_raw"].median()
        tmp["activity_rel_s"] = tmp["activity_raw"] / base
        sensitivity_rows.append({
            "密度_kgL": density,
            "温度口径": temp_label,
            "样本数": len(tmp),
            "相对活性中位": tmp["activity_rel_s"].median(),
            "相对活性P10": tmp["activity_rel_s"].quantile(.10),
            "相对活性P90": tmp["activity_rel_s"].quantile(.90),
            "7月中位": tmp.loc[tmp["时间"].dt.month.eq(7), "activity_rel_s"].median(),
            "8月中位": tmp.loc[tmp["时间"].dt.month.eq(8), "activity_rel_s"].median(),
        })
sensitivity_table = pd.DataFrame(sensitivity_rows)
display(sensitivity_table.round(3))
"""))

cells.append(nbf.v4.new_markdown_cell(r"""## 8. 月度摘要与结果导出

月度值同时给出全部样本与 A+B 级样本。数据稀少月份应连同样本数阅读，不应把单个月中位数解释为精确失活百分比。
"""))

cells.append(nbf.v4.new_code_cell(r"""model["月份"] = model["时间"].dt.to_period("M").astype(str)
monthly_all = model.groupby("月份").agg(
    样本数=("activity_rel", "size"),
    A级样本=("data_grade", lambda s: s.eq("A").sum()),
    AB级样本=("data_grade", lambda s: s.isin(["A", "B"]).sum()),
    相对活性中位_全部=("activity_rel", "median"),
    相对活性P10_全部=("activity_rel", lambda s: s.quantile(.10)),
    相对活性P90_全部=("activity_rel", lambda s: s.quantile(.90)),
    AC中位_wt=("AC_wt", "median"),
    温度中位_C=("T2_mean_C", "median"),
    尾气O2中位_pct=("O2_tail_pct", "median"),
)
monthly_ab = model[model["data_grade"].isin(["A", "B"])].groupby("月份").agg(
    相对活性中位_AB=("activity_rel", "median"),
    非指数状态中位_AB=("activity_nonexp", "median"),
)
monthly = monthly_all.join(monthly_ab)
display(monthly.round(3))

detail_columns = [
    "时间", "data_grade", "Qout_cv", "T2_hour_range_C", "level2_hour_range_pct",
    "PMIDA1_wt", "PMG1_wt", "PMIDA2_wt", "PMG2_wt", "AC_wt",
    "Qout_m3h", "level2_pct", "T2_mean_C", "T2_bottom_C", "P2_gauge_MPa",
    "O2_tail_pct", "pO2_proxy_MPa", "tau2_h", "C_PMIDA1_molL", "C_PMG1_molL",
    "r_obs_molLh", "lh_phi", "activity_raw", "activity_rel",
    "cum_PMIDA_kg_proxy", "load_coverage_to_date", "cycle_id", "activity_nonexp",
]
model[detail_columns].to_csv(ROOT / "catalyst_lh_activity_detail.csv", index=False)
monthly.to_csv(ROOT / "catalyst_lh_activity_monthly.csv")
diagnostics.to_csv(ROOT / "catalyst_lh_model_diagnostics.csv", index=False)
sensitivity_table.to_csv(ROOT / "catalyst_lh_sensitivity.csv", index=False)

print("已导出：")
for name in [
    "catalyst_lh_activity_detail.csv", "catalyst_lh_activity_monthly.csv",
    "catalyst_lh_model_diagnostics.csv", "catalyst_lh_sensitivity.csv",
]:
    print(" -", name)
"""))

cells.append(nbf.v4.new_markdown_cell(r"""## 9. 结论边界与下一步

本程序允许回答：

- 在固定实验室 L–H 参数后，装置观测速率相对机理预测的状态怎样随时间和累计负荷变化；
- 这种变化在密度、温度测点和数据质量分级下是否保持方向一致；
- 补加事件之间的数据是否支持单调下降，还是只能支持平台状态。

本程序暂时不允许回答：

- 绝对本征活性或绝对失活速率常数；
- 每补加 1 kg 催化剂带来的因果效果；
- 自动补加量、剩余寿命或安全联锁阈值。

优先补测：二反液相溶解氧、浆液密度、准确催化剂库存/补加/排放台账，以及化验单位是否为游离酸 wt%。这些数据补齐后，只需替换本笔记本顶部参数和氧浓度字段，无需改变整体模型结构。
"""))

nb.cells = cells
nbf.write(nb, TARGET)
print(f"已生成：{TARGET}")

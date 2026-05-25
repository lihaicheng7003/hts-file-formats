# VCF/BCF 格式手册

VCF（Variant Call Format）描述相对于参考序列的变异、基因型和注释。BCF 是 VCF 的二进制编码，适合大规模计算、压缩和随机访问。VCF 可以表达 SNV、MNV、indel、多等位点、结构变异、breakend、单样本和多样本基因型。

!!! note "版本"
    官方入口列出 VCF v4.1 到 v4.5；当前规范入口说明 VCF v4.5 是 canonical specification。生产文件应在第一行用 `##fileformat=VCFv4.x` 明确版本，并按该版本规则解释字段。

## 文件结构

VCF 由三部分组成：

1. **元信息行**：以 `##` 开头，声明版本、contig、INFO、FILTER、FORMAT、ALT、SAMPLE、PEDIGREE、assembly 等。
2. **列头行**：以 `#CHROM` 开头，固定 8 列之后可有 `FORMAT` 和样本列。
3. **数据记录**：每行描述一个 reference position 上的一组 allele 和样本 genotype。

最小示例：

```text
##fileformat=VCFv4.5
##contig=<ID=chr1,length=248956422>
##INFO=<ID=DP,Number=1,Type=Integer,Description="Total Depth">
##FORMAT=<ID=GT,Number=1,Type=String,Description="Genotype">
#CHROM POS ID REF ALT QUAL FILTER INFO FORMAT sample1
chr1   101 .  A   C   60   PASS   DP=18 GT     0/1
```

实际文件用 TAB 分隔；示例为可读性做了对齐。

## 固定列

| 列 | 含义 | 关键规则 |
| --- | --- | --- |
| `CHROM` | reference sequence 名称 | 应与 `##contig` 和参考 FASTA 一致 |
| `POS` | 1-based position | indel 通常使用左侧锚定碱基 |
| `ID` | variant identifier | 多个 ID 用分号；`.` 表示缺失 |
| `REF` | reference allele | 必须匹配参考序列 |
| `ALT` | alternate allele | 多个 ALT 用逗号；可为 symbolic 或 breakend |
| `QUAL` | Phred-scaled quality | `.` 表示缺失；不同 caller 不宜直接横比 |
| `FILTER` | 过滤状态 | `PASS`、`.`、或分号分隔 filter ID |
| `INFO` | record-level annotations | flag 可无值；其它字段按 header 声明解析 |
| `FORMAT` | sample 字段键列表 | 有样本列时出现 |
| samples | 每个样本的 FORMAT 值 | 与 `FORMAT` 中键的顺序对应 |

## 元信息声明

结构化 header 行通常使用尖括号键值对：

```text
##INFO=<ID=AF,Number=A,Type=Float,Description="Allele Frequency">
##FORMAT=<ID=AD,Number=R,Type=Integer,Description="Allelic depths">
##FILTER=<ID=q10,Description="Quality below 10">
##ALT=<ID=DEL,Description="Deletion">
```

`INFO` 与 `FORMAT` 的核心属性：

| 属性 | 含义 |
| --- | --- |
| `ID` | 字段名 |
| `Number` | 值的数量 |
| `Type` | 值类型 |
| `Description` | 字段说明 |
| `Source/Version` | 可选，常用于注释来源 |

`Number` 的常见取值：

| Number | 含义 | 示例 |
| --- | --- | --- |
| `0` | flag，无显式值 | `DB` |
| `1` | 一个值 | `DP` |
| `A` | 每个 ALT 一个值 | `AC`, `AF` |
| `R` | 每个 allele 一个值，含 REF | `AD` |
| `G` | 每个 genotype 一个值 | `PL`, `GL` |
| `.` | 数量不定或未知 | 某些注释列表 |

`Type` 常见为 `Integer`、`Float`、`Flag`、`Character`、`String`。解析时应先读 header，再决定值的数量和类型。

## INFO、FILTER、FORMAT 的边界

- `INFO` 描述记录整体，不是某个样本的私有属性。
- `FORMAT` 描述样本级字段，每个样本列都按同一 `FORMAT` 键序列解释。
- `FILTER=PASS` 表示通过所有过滤器；`.` 表示过滤未应用或未知；`q10;s50` 表示未通过两个过滤器。
- `QUAL=.` 是缺失，不是 0。
- `INFO/DP` 与 `FORMAT/DP` 可以同时存在，但语义分别是总体深度和样本深度。

## Allele 表示

`REF` 与 `ALT` 是 VCF 的核心。简单 SNV 中二者通常长度为 1；indel 和复杂替换需要锚定碱基。

规范化时要保证：

- `REF` 与参考 FASTA 完全一致。
- allele 使用最左表示。
- 去除可去除的共同前缀/后缀，同时保留必要锚定碱基。
- 多等位点拆分时同步更新所有依赖 allele 数量的字段。

示例：如果参考为 `...TAAA...`，删除一个 `A` 在重复区域内可以有多个文本位置。规范化工具通常会 left-align 到最左可表示位置。

## Genotype

`GT` 使用 allele index：

| 记号 | 含义 |
| --- | --- |
| `0` | REF |
| `1` | 第一个 ALT |
| `2` | 第二个 ALT |
| `.` | 缺失 allele |
| `/` | unphased |
| `|` | phased |

例子：

```text
REF=A ALT=C,G
GT=0/1  # A/C
GT=1/2  # C/G
GT=0|1  # A 与 C 已定相
GT=./.  # diploid genotype 缺失
```

`Number=G` 字段按 genotype 组合数量排列，受 ploidy 和 allele 数影响。拆分 multi-allelic 记录时，`GT/AD/PL/GL/GP` 等字段不能只做字符串替换。

## 常见保留字段

官方规范为常用 ID 保留了语义。不同 caller 仍可能有实现差异，但读写器应尊重标准定义。

| 类别 | 字段 | 用途 |
| --- | --- | --- |
| INFO | `AC` | 每个 ALT 的 allele count |
| INFO | `AF` | 每个 ALT 的 allele frequency |
| INFO | `AN` | 总 allele number |
| INFO | `DP` | combined depth |
| INFO | `END` | variant end position，常用于 SV |
| INFO | `SVTYPE/SVLEN` | 结构变异类型和长度 |
| INFO | `CIPOS/CIEND` | POS/END 的置信区间 |
| FORMAT | `GT` | genotype |
| FORMAT | `GQ` | genotype quality |
| FORMAT | `DP` | sample read depth |
| FORMAT | `AD` | allelic depths for REF and ALT |
| FORMAT | `PL` | normalized Phred-scaled genotype likelihoods |
| FORMAT | `PS/PQ` | phase set / phase quality |

## 多等位点

多等位点是 VCF 复杂性的主要来源：

```text
CHROM POS REF ALT INFO        FORMAT sample
chr1  10  A   C,G AC=3,1;AF=0.3,0.1 GT:AD:PL 1/2:2,6,3:...
```

这里 `AC/AF` 的两个值分别对应 `C` 和 `G`；`AD` 的三个值对应 `A,C,G`；`GT=1/2` 表示两个 ALT。拆成两条 biallelic 记录时，需要重映射 genotype，并处理无法直接表示的组合。

## 结构变异与 breakend

VCF 支持结构变异，但语义比小变异更复杂。

| 表示 | 示例 | 说明 |
| --- | --- | --- |
| symbolic ALT | `<DEL>`, `<DUP>`, `<INV>`, `<INS>` | 用 `SVTYPE`、`END`、`SVLEN` 补充 |
| breakend | `N]chr2:321]` | 描述断点连接方向和 mate 位置 |
| single breakend | `A.` 或 `.A` | 只有一端可定位 |
| spanning deletion | `*` | 表示上游 deletion 覆盖本位点 |

结构变异常用字段包括 `END`、`SVTYPE`、`SVLEN`、`CIPOS`、`CIEND`、`MATEID`、`EVENT`、`HOMLEN`、`HOMSEQ`。比较 SV 时通常要指定 reciprocal overlap、breakpoint distance、type matching 等规则，不能只按 `POS/REF/ALT` 字符串相等。

## Phasing、样本与 pedigree

- `GT` 中 `|` 表示 phased genotype；`/` 表示 unphased。
- `PS` 可把同一 phase set 的 phased genotype 连起来。
- `##SAMPLE` 可描述样本元数据。
- `##PEDIGREE` 或 pedigree 相关 header 可描述家系关系。
- 多样本 VCF 中样本名来自 `#CHROM` 行之后的列名，不应从文件名推断。

## BCF

BCF 是 VCF 的二进制表示，保留 VCF 的 header 和 record 语义，但把字段按类型编码为更适合机器读写的结构。

实现层面的要点：

- BCF header 仍然是理解 INFO/FORMAT 编码的字典。
- 字符串、整数、浮点、向量和缺失值有专门编码。
- BCF 对大规模多样本文件通常比文本 VCF 更快、更小。
- 文本 VCF 与 BCF 转换应保持 header 完整，否则字段 ID 到字典编号的映射会失效。

## 压缩与索引

VCF 随机访问通常使用 bgzip 压缩和 tabix/CSI 索引：

```bash
bgzip cohort.vcf
tabix -p vcf cohort.vcf.gz
bcftools index --csi cohort.vcf.gz
```

注意事项：

- 普通 gzip 不是 BGZF，不能用于 tabix 随机访问。
- 索引前必须按 `CHROM,POS` 与 header contig 顺序排序。
- TBI 有坐标范围限制；超长 contig 或特殊坐标建议使用 CSI。
- Header 中 contig 顺序会影响输出顺序和 merge 行为。

## 解析与校验清单

- 第一行 `##fileformat` 与实际写法一致。
- `##contig` 覆盖所有 `CHROM`，并与参考 FASTA 长度一致。
- 所有 `INFO/FILTER/FORMAT/ALT` ID 都有 header 声明。
- `REF` allele 已用同一参考 FASTA 校验。
- `Number=A/R/G` 字段在多等位点拆分、合并、子集样本后被正确更新。
- `GT` 的 allele index 没有引用不存在的 ALT。
- 缺失值 `.`、空字段、flag 字段和零值没有混淆。
- 结构变异记录包含足够的 `END/SVTYPE/SVLEN/MATEID` 等上下文。
- `.vcf.gz` 由 bgzip 生成，并随附 `.tbi` 或 `.csi`。

# SAM/BAM/CRAM 格式手册

SAM、BAM、CRAM 都保存 read/template 到参考序列的比对信息。SAM 是文本表示，BAM 是同一数据模型的二进制 BGZF 压缩表示，CRAM 是参考序列感知的压缩表示。三者共享核心语义：header 描述参考、样本和处理链；alignment record 描述每个 segment 的坐标、CIGAR、flag、序列、质量值和可选标签。

| 格式 | 本质 | 典型后缀 | 主要用途 | 关键依赖 |
| --- | --- | --- | --- | --- |
| SAM | TAB 分隔文本 | `.sam` | 调试、教学、少量中间结果 | header 与字段语法 |
| BAM | SAM 的二进制编码 | `.bam` | 常规存储、排序、索引、随机访问 | BGZF、BAM binary layout、BAI/CSI |
| CRAM | 参考感知压缩编码 | `.cram` | 长期归档、大规模分发 | 参考 MD5/URI、container/slice、codec |

!!! note "官方规范入口"
    SAM/BAM/BAI 的规范是 `SAMv1`；标准 optional tags 在 `SAMtags`；CRAM 3.x 在 `CRAMv3`；通用索引在 `CSIv1` 与 `tabix`。入口见 [HTS format specifications](https://samtools.github.io/hts-specs/)。

## 文件层级

一个 alignment 文件可以按下面的层级理解：

1. **文件头**：声明格式版本、排序方式、参考序列、read group、program chain、注释。
2. **alignment section**：每条记录描述一个 segment 的比对或未比对状态。
3. **optional fields**：用 `TAG:TYPE:VALUE` 扩展标准字段，承载 edit distance、alignment score、barcode、read group、UMI、supplementary alignment 等信息。
4. **外部索引**：BAM 常见 `.bai` 或 `.csi`；CRAM 常见 `.crai` 或 `.csi`。索引不是数据本体，但随机访问通常依赖它。

## 字符、排序与坐标约定

- SAM 文本通常按 7-bit US-ASCII 可打印字符组织，字段以 TAB 分隔，行以换行结束。
- SAM/VCF 文本坐标是 **1-based**；BAM 内部 `pos` 是 **0-based**。
- BED 是 0-based half-open。SAM 转 BED 时起点通常减 1，终点要用 CIGAR 的参考跨度计算。
- coordinate sort 不是只看 `POS`，还要考虑 reference 顺序。reference 顺序来自 header 中 `@SQ` 的出现顺序。
- queryname sort 的比较规则由工具实现决定；不能假设所有工具对同名、多段、secondary/supplementary 记录的局部顺序完全相同。

### 名称与字符约束

SAM 允许 read 名、reference 名和 tag 值中出现相当宽的可打印字符集合，但实际工具链对字符更保守。为了最大兼容性：

- `QNAME` 避免空白、控制字符和反斜杠转义需求；`*` 只用于缺失名称。
- `RNAME`/`SN` 不应包含逗号、方括号、花括号、尖括号、空白以及会和 region 语法冲突的冒号。
- `TAG` 必须是两个字符，通常用大小写字母和数字；标准 tag 使用大写组合。
- 文本字段中的 `\t` 不是两个字符的转义序列，而是字段分隔符；值里不能直接包含 TAB。
- Header 中结构化 tag 使用 `TAG:VALUE`，alignment optional field 使用 `TAG:TYPE:VALUE`，两者不要混淆。

### 排序状态

`@HD SO` 描述文件的主排序状态，常见值如下：

| `SO` | 含义 | 常见用途 |
| --- | --- | --- |
| `unknown` | 未声明或无法确定 | 临时文件、混合来源文件 |
| `unsorted` | 未排序 | aligner 原始输出、调试 |
| `queryname` | 按 query/template 名称排序 | fixmate、某些 duplicate marking 前处理 |
| `coordinate` | 按 reference 和坐标排序 | 建索引、按区间随机访问 |

`@HD SS` 可进一步描述 sub-sort，例如 minimiser 排序或 queryname 的自然排序/字典排序。很多工具只看 `SO`，因此即使写了 `SS`，也不能假设所有软件都能理解。

## Header

Header 行以 `@` 开头，但不是注释。下游工具会依赖 header 判断参考序列、排序方式、样本归属和处理历史。

| 行 | 用途 | 常用标签 |
| --- | --- | --- |
| `@HD` | header 元信息 | `VN` 格式版本，`SO` 排序，`GO` 分组，`SS` sub-sort |
| `@SQ` | reference sequence dictionary | `SN` 名称，`LN` 长度，`M5` MD5，`UR` URI，`AS` assembly，`SP` species |
| `@RG` | read group | `ID`、`SM`、`LB`、`PL`、`PU`、`CN`、`DS`、`DT` |
| `@PG` | program chain | `ID`、`PN`、`VN`、`CL`、`PP` |
| `@CO` | 自由文本注释 | 整行注释内容 |

Header 的常见要求：

- `@SQ SN` 必须能与 alignment 记录的 `RNAME/RNEXT` 对应。
- `@SQ LN` 应与参考 FASTA 的真实长度一致。
- 如果写入 `M5`，应是参考序列大写、去除空白后的 MD5。
- `@RG ID` 是记录中 `RG:Z` 标签引用的键；`SM` 是样本名，不等同于 read group ID。
- `@PG PP` 用于串联处理链。连续处理文件时应追加 program record，而不是把历史覆盖掉。

### Header tag 详解

`@HD` 常用 tag：

| Tag | 含义 | 说明 |
| --- | --- | --- |
| `VN` | SAM 格式版本 | 例如 `1.6`；表示写出时遵循的规范版本 |
| `SO` | 排序顺序 | `coordinate` 文件才能可靠建立普通坐标索引 |
| `GO` | 分组顺序 | 较少使用；描述记录分组方式 |
| `SS` | 子排序 | 对 `SO` 的进一步细化 |

`@SQ` 常用 tag：

| Tag | 含义 | 说明 |
| --- | --- | --- |
| `SN` | reference 名称 | 必需；alignment 记录通过 `RNAME` 引用 |
| `LN` | reference 长度 | 必需；用于坐标校验和索引 |
| `AH` | alternate locus | 描述 alternate locus 与主组装的位置关系 |
| `AN` | alternative names | 逗号分隔别名，例如 `chr1,1` 的映射关系 |
| `AS` | assembly | 参考组装名 |
| `DS` | description | 自由描述 |
| `M5` | MD5 checksum | 用于确认 reference 内容 |
| `SP` | species | 物种 |
| `TP` | molecule topology | `linear` 或 `circular` |
| `UR` | URI | reference 序列位置，可为本地或远程 URI |

`@RG` 常用 tag：

| Tag | 含义 | 说明 |
| --- | --- | --- |
| `ID` | read group ID | 必需；应在文件内唯一 |
| `SM` | sample | 变异分析和联合分析依赖该值 |
| `LB` | library | duplicate marking 常按 library 解释 |
| `PL` | platform | 如 `ILLUMINA`、`ONT`、`PACBIO` |
| `PU` | platform unit | 常用于 lane/barcode 级区分 |
| `CN` | sequencing center | 测序中心 |
| `DS` | description | 说明 |
| `DT` | date | ISO 风格日期较易互操作 |
| `PI` | predicted median insert size | 成对测序的预期 insert size |

`@PG` 常用 tag：

| Tag | 含义 | 说明 |
| --- | --- | --- |
| `ID` | program record ID | 必需；文件内唯一 |
| `PN` | program name | 程序名 |
| `VN` | program version | 程序版本 |
| `CL` | command line | 运行命令 |
| `PP` | previous program ID | 串联处理链 |

!!! warning "Header 合并不是字符串拼接"
    合并 BAM/CRAM 时，`@SQ` 顺序、`@RG ID` 唯一性、`@PG ID` 唯一性都可能冲突。可靠做法是用 htslib/samtools/picard 等工具按语义合并 header，而不是简单拼接文本。

## SAM Alignment 必需字段

每条 alignment 记录至少 11 个 TAB 分隔字段，后面可以跟任意 optional fields。

| 字段 | 类型 | 说明 | 关键规则 |
| --- | --- | --- | --- |
| `QNAME` | string | query/template 名称 | `*` 表示缺失；同一 template 的多个 segment 通常共享 QNAME |
| `FLAG` | int | bitwise flag | 0 到 4095 的组合；用本站 flag 解释器拆解 |
| `RNAME` | string | 当前 segment 的 reference | 未比对时常为 `*`；否则应出现在 `@SQ` |
| `POS` | int | 1-based leftmost mapping position | 未比对或未知时为 0 |
| `MAPQ` | int | mapping quality | `255` 表示不可用，不代表最高质量 |
| `CIGAR` | string | 比对操作 | 未比对时为 `*`；与 SEQ 长度和参考跨度有约束 |
| `RNEXT` | string | next segment reference | `=` 表示与 `RNAME` 相同；未知为 `*` |
| `PNEXT` | int | next segment 位置 | 1-based；未知为 0 |
| `TLEN` | int | observed template length | 正负号依赖 template 左右端；单端或未知常为 0 |
| `SEQ` | string | segment sequence | `*` 表示缺失；hard-clipped 碱基不出现 |
| `QUAL` | string | ASCII base qualities | 与 `SEQ` 等长；`*` 表示质量缺失 |

!!! warning "unmapped 不等于其它字段无意义"
    `0x4` 表示当前 segment unmapped。此时 `RNAME/POS/CIGAR/MAPQ` 可能是占位，也可能保留 mate 信息或 aligner 的内部约定。解析器应先看 flag，再解释坐标字段。

### 字段级约束

| 字段 | 取值约束 | 解析提示 |
| --- | --- | --- |
| `QNAME` | 不应超过规范允许的名称长度；`*` 表示缺失 | 同名记录不保证相邻，除非文件 queryname sorted |
| `FLAG` | 非负整数；已定义 bit 到 `0x800` | 高于已定义范围的 bit 应谨慎处理 |
| `RNAME` | `*` 或 header `@SQ SN` | 如果 `@SQ` 存在，非 `*` 名称应能查到 |
| `POS` | 0 或正整数 | `0` 表示未知；非零时是 1-based |
| `MAPQ` | 0 到 255 | 255 是 unavailable |
| `CIGAR` | `*` 或 `([0-9]+[MIDNSHP=X])+` | 操作长度不能为 0 |
| `RNEXT` | `*`、`=` 或 reference name | `=` 只表示与本记录 `RNAME` 相同 |
| `PNEXT` | 0 或正整数 | 只有 next segment 信息存在时才有意义 |
| `TLEN` | 有符号整数 | 正负号不等于 read strand |
| `SEQ` | `*` 或 IUPAC 碱基码 | 在 SAM 中按记录方向存储；若 `0x10` 设置，SEQ 是 reverse-complemented 后的序列 |
| `QUAL` | `*` 或 ASCII quality | 非 `*` 时长度必须等于 `SEQ` |

### 一个完整记录的拆解

```text
r001  99  chr1  7  30  8M2I4M1D3M  =  37  39  TTAGATAAAGGATACTG  *  NM:i:3  RG:Z:rg1
```

| 部分 | 解释 |
| --- | --- |
| `r001` | template/read 名称 |
| `99` | `0x1 + 0x2 + 0x20 + 0x40`，paired、proper pair、mate reverse、first |
| `chr1:7` | 当前 segment 从 chr1 的 1-based 第 7 位开始 |
| `30` | mapping quality |
| `8M2I4M1D3M` | query 有插入、reference 有删除 |
| `= 37` | mate 在同一 reference 的第 37 位 |
| `39` | observed template length |
| `NM:i:3` | edit distance 为 3 |
| `RG:Z:rg1` | 属于 read group `rg1` |

## FLAG

`FLAG` 是 bit field，不是枚举值。一个整数可以同时设置多个 bit。

| Hex | Dec | 规范含义 | 实务解释 |
| --- | ---: | --- | --- |
| `0x1` | 1 | template has multiple segments | paired/multi-segment |
| `0x2` | 2 | each segment properly aligned | “proper” 由 aligner 定义 |
| `0x4` | 4 | segment unmapped | 当前记录未比对 |
| `0x8` | 8 | next segment unmapped | mate/next 未比对 |
| `0x10` | 16 | SEQ reverse complemented | 当前记录在反向链 |
| `0x20` | 32 | next segment reverse complemented | mate/next 在反向链 |
| `0x40` | 64 | first segment | template 中第一段 |
| `0x80` | 128 | last segment | template 中最后一段 |
| `0x100` | 256 | secondary alignment | 非 primary 多重比对 |
| `0x200` | 512 | fails platform/vendor QC | 未通过平台/供应商质控 |
| `0x400` | 1024 | duplicate | PCR 或 optical duplicate |
| `0x800` | 2048 | supplementary alignment | chimeric/split alignment 的补充记录 |

常见过滤示例：

```bash
samtools view -f 2 in.bam          # 只保留设置 0x2 的记录
samtools view -F 4 in.bam          # 排除当前 unmapped 的记录
samtools view -F 0x900 in.bam      # 排除 secondary 和 supplementary
samtools view -f 0x40 -F 0x4 in.bam # 已比对 read1
```

### FLAG 组合语义

- `0x1` 未设置时，`0x2/0x8/0x20/0x40/0x80` 通常没有完整 mate 语义。
- `0x2` 不是“两个 read 都 mapped”的简单同义词；它表示 aligner 认为 template 的每个 segment 按预期正确比对。
- `0x4` 设置后，当前记录的 `RNAME/POS/CIGAR/MAPQ` 不应参与常规 coverage 或 variant evidence 计算。
- `0x8` 设置后，mate 的 `RNEXT/PNEXT` 可能仍保留信息，也可能为未知。
- `0x10` 说明 `SEQ` 已按 reverse-complemented 方向存储；恢复原始测序方向需要反向互补序列并反转质量值。
- `0x100` secondary 常用于多重比对；`0x800` supplementary 常用于 split/chimeric alignment。二者都不是 duplicate 的同义词。
- `0x200` 和 `0x400` 通常由后处理或平台质控给出，不应假设 aligner 原始输出一定设置。

### 典型 FLAG 值

| FLAG | Hex | 常见解释 |
| ---: | --- | --- |
| 0 | `0x0` | 单端、mapped、forward、primary、非 duplicate、通过 QC |
| 4 | `0x4` | 当前 read unmapped |
| 16 | `0x10` | 当前 read mapped 到 reverse strand |
| 99 | `0x63` | paired/proper，read1 forward，mate reverse |
| 147 | `0x93` | paired/proper，read2 reverse，mate forward |
| 83 | `0x53` | paired/proper，read1 reverse，mate forward |
| 163 | `0xA3` | paired/proper，read2 forward，mate reverse |
| 2048 | `0x800` | supplementary alignment |

## CIGAR

CIGAR 描述 query 与 reference 的对齐关系。`MIDNSHP=X` 各操作是否消耗 query/reference 如下：

| 操作 | 消耗 query | 消耗 reference | 说明 |
| --- | --- | --- | --- |
| `M` | 是 | 是 | alignment match，可为 match 或 mismatch |
| `I` | 是 | 否 | insertion to reference |
| `D` | 否 | 是 | deletion from reference |
| `N` | 否 | 是 | skipped region，RNA-seq 常表示 intron |
| `S` | 是 | 否 | soft clipping，序列保留在 `SEQ` |
| `H` | 否 | 否 | hard clipping，序列不在 `SEQ` |
| `P` | 否 | 否 | padding |
| `=` | 是 | 是 | sequence match |
| `X` | 是 | 是 | sequence mismatch |

校验 CIGAR 时重点检查：

- `SEQ` 长度等于 `M/I/S/=/X` 操作长度之和；`SEQ=*` 时例外。
- 参考跨度只计算 `M/D/N/=/X`。
- `H` 只能在两端；`S` 只能在两端，或夹在 `H` 与其它操作之间。
- `D` 与 `N` 都消耗 reference，但语义不同。variant calling、RNA-seq junction 统计和 coverage 计算会区别对待。
- BAM 中 CIGAR 操作数超过 65535 时，会使用标准 `CG:B,I` 标签保存完整 CIGAR。

### CIGAR 计算示例

| CIGAR | Query 消耗 | Reference 消耗 | 说明 |
| --- | ---: | ---: | --- |
| `100M` | 100 | 100 | 100bp read 全长比对，`M` 不区分 mismatch |
| `5S95M` | 100 | 95 | 5bp soft clip 保留在 `SEQ` |
| `10M2I88M` | 100 | 98 | query 相对 reference 插入 2bp |
| `40M3D60M` | 100 | 103 | reference 上有 3bp deletion |
| `50M100N50M` | 100 | 200 | RNA-seq 中常表示跨 intron |
| `10H90M` | 90 | 90 | 10bp hard clip 不在 `SEQ` 中 |

给定 `POS=101`、`CIGAR=10M2I5M3D4M`：

- query 消耗为 `10 + 2 + 5 + 4 = 21`。
- reference 消耗为 `10 + 5 + 3 + 4 = 22`。
- SAM 1-based 覆盖区间是 `101..122`。
- 转为 BED half-open 区间是 `[100,122)`。

### CIGAR、MD 与 NM

`CIGAR` 只说明 alignment 的结构，不完整说明所有碱基差异：

- `M` 包含 match 和 mismatch；要区分 mismatch，可使用 `=`/`X`，或结合 `MD:Z` 与参考序列。
- `MD:Z` 描述参考上的 mismatch 和 deletion，不描述 insertion。
- `NM:i` 是 edit distance，通常包含 mismatch、insertion、deletion，但具体 aligner 仍可能有细节差异。
- 对 indel realignment、variant calling 或 consensus 生成，不应只用 `CIGAR` 忽略 `MD/NM` 和参考序列。

## MAPQ、TLEN 与 mate 字段

`MAPQ` 是 Phred-scaled mapping uncertainty，但不同 aligner 的计算方式不同。`255` 是“不可用”，不能当作高质量。

`RNEXT/PNEXT/TLEN` 只在 multi-segment template 中有完整意义：

- `RNEXT="="` 表示 next segment 与当前 `RNAME` 相同。
- `PNEXT` 是 next segment 的 1-based leftmost coordinate。
- `TLEN` 是 template 的 observed length；左端 segment 通常为正，右端 segment 通常为负，未定义时为 0。
- secondary/supplementary 记录的 mate 字段可能沿用 primary 信息，统计 insert size 时要先过滤记录类别。

### TLEN 的实务规则

对于同一 reference 上的一对 primary alignment，`TLEN` 通常取 template 最左端到最右端的长度。左端记录为正，右端记录为负；如果两条记录起点相同，正负选择可能由工具约定决定。跨 reference、single-end、unmapped 或信息不足时常为 0。

不要用 `abs(TLEN)` 直接当作插入片段的“生物学 insert size”而不做过滤。实际统计前通常要排除 unmapped、secondary、supplementary、duplicate、QC fail，并限制同 reference、proper pair 和合理 MAPQ。

## Optional Fields

Optional field 格式为 `TAG:TYPE:VALUE`。`TAG` 是两个字符；小写 tag、`X?`、`Y?`、`Z?` 通常留给本地或私有用途。标准类型包括：

| 类型 | 含义 | 示例 |
| --- | --- | --- |
| `A` | 单个可打印字符 | `XS:A:+` |
| `i` | 整数 | `NM:i:1` |
| `f` | 浮点数 | `de:f:0.02` |
| `Z` | 可打印字符串 | `RG:Z:rg1` |
| `H` | 十六进制字节数组 | `RX:H:ACGT` |
| `B` | 数组 | `BQ:B:C,10,20,30` |

常见标准 tag：

| Tag | 类型 | 用途 |
| --- | --- | --- |
| `NM` | `i` | edit distance |
| `MD` | `Z` | 不访问参考时描述 mismatch/deletion |
| `AS` | `i` | alignment score |
| `RG` | `Z` | read group ID |
| `SA` | `Z` | supplementary alignment 列表 |
| `MC` | `Z` | mate CIGAR |
| `MQ` | `i` | mate mapping quality |
| `BC/QT` | `Z` | sample barcode 与质量 |
| `CR/CY/CB` | `Z` | single-cell barcode 原始/质量/校正 ID |
| `OX/BZ/RX/QX` | `Z` | UMI / molecular barcode |
| `MM/ML/MN` | `Z/B/C/i` | base modification 注释 |

!!! note "tag 不是自由文本"
    标准 tag 的语义由 `SAMtags` 定义；私有 tag 应避免与标准 tag 冲突。实现解析器时应按 `TYPE` 解码，而不是只按 tag 名猜测值类型。

### Optional field 类型细节

`B` 数组类型写作 `B:<subtype>,v1,v2,...`，其中 subtype 可为整数或浮点子类型：

| subtype | 含义 |
| --- | --- |
| `c` | int8 |
| `C` | uint8 |
| `s` | int16 |
| `S` | uint16 |
| `i` | int32 |
| `I` | uint32 |
| `f` | float |

例子：

```text
ML:B:C,128,0,255
BQ:B:C,30,31,30,28
```

解析 optional fields 时建议遵循以下顺序：

1. 先按 TAB 切分 alignment 记录，取第 12 列之后的字段。
2. 校验字段至少包含两个冒号，并读取前两个字符作为 tag。
3. 根据 `TYPE` 解析 value；不要把所有值都当字符串。
4. 对标准 tag 再应用语义校验，例如 `RG:Z` 应能在 header `@RG ID` 中找到。
5. 对未知 tag 保留原值，避免读写循环丢失工具私有信息。

### 标准 tag 分组

| 分组 | Tags | 说明 |
| --- | --- | --- |
| 比对质量与差异 | `NM`, `MD`, `AS`, `UQ`, `SM`, `AM` | mismatch、edit distance、alignment score、mate/模板质量 |
| Mate 信息 | `MC`, `MQ`, `ms` | mate CIGAR、mate MAPQ、mate score |
| 多重/补充比对 | `SA`, `HI`, `IH`, `NH`, `CC`, `CP` | split alignment、多重比对编号和数量 |
| Read group 与程序 | `RG`, `PG` | 关联 header 中的 `@RG`、`@PG` |
| Barcode 与 UMI | `BC`, `QT`, `RX`, `QX`, `OX`, `BZ`, `MI` | 样本条码、UMI、分子标识 |
| 单细胞 | `CB`, `CR`, `CY`, `UB`, `UR`, `UY` | cell barcode 和 UMI 的原始/校正/质量 |
| Base modification | `MM`, `ML`, `MN` | 修饰碱基类型、位置和概率 |

`SA:Z` 的常见格式为：

```text
SA:Z:rname,pos,strand,CIGAR,mapQ,NM;...
```

其中 `pos` 是 1-based，`strand` 为 `+` 或 `-`。它通常出现在 chimeric/split alignment 的 primary 与 supplementary 记录上，用来互相指向其它片段。

## BAM

BAM 是 SAM alignment 记录的二进制编码，通常外层使用 BGZF。BAM 文件由 magic、二进制 header、reference dictionary 和压缩的 alignment records 组成。

重要实现点：

- BAM 内部坐标是 0-based；SAM 展示为 1-based。
- bin 字段用于 BAI/CSI 的层级 binning 索引。
- `l_seq` 决定 SEQ/QUAL 长度；SEQ 每个碱基用 4-bit 编码。
- QUAL 保存为原始 Phred 值，不是 SAM 文本里的 ASCII 加 33。
- CIGAR 在 BAM 中每个操作编码为 `(length << 4) | op`。
- BAM 中 reference id 是 header reference dictionary 的数组下标；`-1` 表示无 reference。

### BAM 文件结构

BAM 解压后的逻辑结构如下：

| 区段 | 内容 | 说明 |
| --- | --- | --- |
| magic | `BAM\1` | 4 字节 magic |
| header text | SAM header 文本 | 长度前缀加原始 header 字符串 |
| reference list | `n_ref` 个 reference | 每个包含名称和长度 |
| alignment records | 多条二进制记录 | 每条以 `block_size` 开头 |

Reference list 中的 reference 顺序决定 `refID` 的编号，也决定 coordinate sort 和索引中的 reference 顺序。SAM 文本里的 `RNAME` 在 BAM 中不是重复存储字符串，而是存储对应 `refID`。

### BAM alignment record 字段

每条 BAM 记录的固定区和变长区可以按下表理解：

| 字段 | 类型 | SAM 对应 | 说明 |
| --- | --- | --- | --- |
| `block_size` | int32 | 整条记录长度 | 不含自身 4 字节 |
| `refID` | int32 | `RNAME` | header reference 下标，`-1` 表示无 |
| `pos` | int32 | `POS` | 0-based leftmost coordinate，`-1` 表示无 |
| `l_read_name` | uint8 | `QNAME` | 包含结尾 NUL |
| `mapq` | uint8 | `MAPQ` | 0 到 255 |
| `bin` | uint16 | 索引用 | reg2bin 结果 |
| `n_cigar_op` | uint16 | `CIGAR` | CIGAR 操作数 |
| `flag` | uint16 | `FLAG` | bit field |
| `l_seq` | int32 | `SEQ` 长度 | query 序列长度 |
| `next_refID` | int32 | `RNEXT` | mate reference 下标 |
| `next_pos` | int32 | `PNEXT` | 0-based mate position |
| `tlen` | int32 | `TLEN` | observed template length |
| `read_name` | char[] | `QNAME` | NUL 结尾 |
| `cigar` | uint32[] | `CIGAR` | 每个操作为长度和 op code |
| `seq` | uint8[] | `SEQ` | 每字节两个 4-bit 碱基 |
| `qual` | uint8[] | `QUAL` | 原始 Phred；缺失时通常全为 `0xff` |
| `aux` | bytes | optional fields | BAM 编码的 tag/type/value |

### BAM CIGAR 与 SEQ 编码

CIGAR op code：

| Code | Op |
| ---: | --- |
| 0 | `M` |
| 1 | `I` |
| 2 | `D` |
| 3 | `N` |
| 4 | `S` |
| 5 | `H` |
| 6 | `P` |
| 7 | `=` |
| 8 | `X` |

SEQ 使用 4-bit 编码：

| Code | Base |
| ---: | --- |
| 1 | `A` |
| 2 | `C` |
| 4 | `G` |
| 8 | `T` |
| 15 | `N` |

其它 IUPAC 碱基也有对应 bit-mask 编码。解析器不能假设只有 A/C/G/T/N。

### BAM 与 SAM 转换中的差异

- BAM `pos=-1` 转为 SAM `POS=0`。
- BAM `refID=-1` 转为 SAM `RNAME=*`。
- BAM QUAL 是原始 Phred；SAM QUAL 是每个 Phred 加 33 后的 ASCII 字符。
- BAM CIGAR op count 超过 `uint16` 可表达范围时，需要通过 `CG:B,I` 保存完整 CIGAR。
- BAM aux 字段保留类型信息；转 SAM 后以 `TAG:TYPE:VALUE` 显示。

## BGZF、BAI 与 CSI

BGZF 是兼容 gzip 的分块压缩格式，每个块可以独立解压，并通过 virtual offset 定位到块内字节。普通 gzip 压缩的 `.bam` 不能被当作可随机访问 BAM。

| 索引 | 适用 | 特点 |
| --- | --- | --- |
| BAI | BAM coordinate sort | 传统索引；对 reference 长度有上限 |
| CSI | BAM/CRAM/通用坐标文件 | binning 更通用，适合超长 contig |
| CRAI | CRAM | CRAM 专用索引，按 container/slice 定位 |

建索引前通常要求文件按 coordinate 排序，且 header 的 `@HD SO` 应与实际排序一致。索引能加速 genomic interval 查询，但不能替代按 tag、MAPQ、sample 等条件的全文件扫描。

### BGZF virtual offset

BGZF virtual offset 是一个 64-bit 值：

- 高 48 bit 表示压缩文件中 BGZF block 的起始字节偏移。
- 低 16 bit 表示解压后 block 内偏移。

这个设计让工具可以先 seek 到压缩块，再解压单个块并定位块内记录。BAM/VCF 的随机访问依赖这个能力；普通 gzip 没有这种 block-level seek 语义。

### BAI binning 与 linear index

BAI 使用分层 binning：

- 对每条 reference 单独建立索引。
- 每个 bin 存一组 chunk，chunk 是 `[beg,end)` virtual offset 范围。
- linear index 以固定窗口记录最小 virtual offset，用于减少扫描范围。

BAI 的限制包括：

- 主要面向 BAM。
- reference 长度和坐标范围有上限。
- 只能支持按 genomic interval 的查询，不能支持“按 read name”或“按 optional tag”随机查找。

CSI 是 BAI 的泛化版本，允许不同最小 shift 和深度，更适合超长 reference 和其它坐标排序文件。

## CRAM

CRAM 不是“压缩后的 BAM”这么简单。它按 container、slice、block 组织数据，把 alignment record 拆成 data series，再用编码表和 codec 压缩。

CRAM 的核心概念：

- **file definition**：标识 CRAM 版本和文件 ID。
- **SAM header container**：保存 SAM header。
- **container**：一组 slice 和 compression header。
- **slice**：通常覆盖某个 reference 区间，也可以存放 unmapped 或 multi-reference 数据。
- **block**：实际压缩数据块，按 content type 与 content id 区分。
- **data series**：如 BF(flag)、CF(compression bit flags)、RI(reference id)、AP(alignment position)、RG(read group)、RN(read name)、QS(quality scores) 等。
- **preservation map**：说明 read names、quality scores、reference required 等是否保留或如何处理。
- **reference MD5/URI**：用于确认解码时使用的参考序列严格匹配。

CRAM 的参考依赖是生产环境最常见问题：

- 解码时工具可能从本地 FASTA、`REF_PATH`、`REF_CACHE`、header URI 或 refget 查找参考。
- 参考必须按序列内容匹配，不能只看名字相同。
- 可以嵌入参考片段，但会增加体积，并且不是所有工作流都选择这样做。
- 长期归档 CRAM 时应同时保存 FASTA、`.fai`、sequence dictionary、MD5 或可长期访问的 refget 标识。

### CRAM 文件结构

CRAM 文件从外到内通常可分为：

| 层级 | 内容 | 说明 |
| --- | --- | --- |
| File definition | magic、版本、file ID | 标识 CRAM 文件和版本 |
| SAM header container | SAM header | 与 SAM/BAM 共享 header 语义 |
| Data container | 多个 slice 和 block | 主数据单元 |
| EOF container | 结束标记 | 帮助检测截断 |

Container 级元数据通常包括记录数量、base 数、block 数、reference context、checksum 和 landmarks。Landmarks 指向 container 内各 slice 的起点，便于随机访问。

### Container、slice 与 block

| 概念 | 作用 | 常见字段 |
| --- | --- | --- |
| Container | 一组相近记录的压缩单元 | record count、base count、reference id/start/span |
| Compression header | 描述如何解码 data series | preservation map、data series encoding map、tag encoding map |
| Slice | container 内更小的定位单元 | sequence id、alignment start/span、record count、mate 信息 |
| Block | 实际压缩数据 | content type、content id、method、uncompressed/compressed size |

CRAM 可以有 single-reference slice、multi-reference slice 和 unmapped slice。按区间查询时，索引定位到相关 container/slice 后仍可能需要解码一部分额外记录。

### Data series

CRAM 不直接把一整条 SAM 记录逐字段写入，而是拆成 data series。常见 data series 包括：

| Series | 含义 |
| --- | --- |
| `BF` | BAM bit flags |
| `CF` | CRAM compression bit flags |
| `RI` | reference id |
| `RL` | read length |
| `AP` | alignment position |
| `RG` | read group |
| `RN` | read name |
| `MF/NS/NP/TS` | mate flags、mate reference、mate position、template size |
| `NF` | number of records |
| `FN/FC/FP` | feature count、feature code、feature position |
| `BA` | base |
| `QS` | quality score |
| `TL` | tag id list |

Read features 描述相对参考的差异，例如 substitution、insertion、deletion、soft clip、padding、base quality score 等。因为 CRAM 可以参考 reference 重建匹配碱基，所以参考序列是否可用直接影响可解码性。

### 编码与压缩

CRAM 的 compression header 指定每个 data series 和 tag 使用的 encoding。常见编码/压缩思想包括：

- External block：把某类数据放到独立 block 中。
- Huffman、Beta、Gamma、Subexponential、Byte-array 等编码。
- rANS、gzip、bzip2、lzma、rans4x8/rans4x16、name tokeniser 等 block compression codec。
- Preservation map 决定 read name、quality score、substitution matrix、reference requirement 等保留策略。

不同 CRAM 版本和实现支持的 codec 有差异。为了长期兼容，生产交付时应避免依赖过新或过少工具支持的编码组合，或者明确最低解码工具版本。

### CRAM 参考查找

CRAM 解码器通常按以下线索查找 reference：

1. 用户显式指定的 FASTA。
2. `REF_PATH`/`REF_CACHE` 环境变量。
3. Header `@SQ M5` 对应的 MD5 缓存。
4. Header `@SQ UR` 指向的位置。
5. refget 或其它远程 reference 服务。

如果参考不匹配，可能出现解码失败、碱基重建错误或 MD5 校验失败。只保存 `.cram` 而不保存参考信息，是长期归档中的高风险做法。

### CRAM 与 BAM 的取舍

| 维度 | BAM | CRAM |
| --- | --- | --- |
| 压缩率 | 较低 | 通常更高 |
| 解码依赖 | 不依赖外部 reference | 通常依赖 reference |
| 兼容性 | 最广 | 现代工具支持良好，但需注意版本 |
| 随机访问 | BAI/CSI | CRAI/CSI |
| 长期归档 | 文件自足性更强 | 需要 reference 归档策略 |

## Supplementary、secondary 与 chimeric alignment

同一个 read 可能出现多条记录：

- **primary**：没有 `0x100` 和 `0x800` 的主记录。
- **secondary**：`0x100`，通常表示多重比对的非主记录。
- **supplementary**：`0x800`，通常表示 chimeric/split alignment 的补充片段。
- `SA:Z` 标签把 chimeric alignment 的其它片段串起来，字段通常包含 reference、position、strand、CIGAR、MAPQ、NM。

统计 reads、coverage、duplicate rate 或 variant evidence 时，必须明确是否纳入 secondary/supplementary。

### Primary line 的选择

对于 chimeric alignment，规范要求同一 read 的多条记录中有一条是 representative alignment。该记录通常不设置 `0x100` 或 `0x800`，其它片段可设置 `0x800`。Primary 的选择由 aligner 决定，可能基于最长片段、最高分数或其它策略。

多重比对和 chimeric alignment 可以同时存在。一个 read 可能既有多个候选位置，又在某个候选位置内部是 split alignment。下游工具若只简单保留“非 secondary”记录，仍可能包含 supplementary 记录；若只简单保留“非 supplementary”记录，仍可能包含 secondary 记录。

## 常见工作流与文件状态

| 步骤 | 输入 | 输出状态 | 注意事项 |
| --- | --- | --- | --- |
| align | FASTQ + FASTA | SAM/BAM/CRAM，常未排序 | header 应包含 `@SQ`、`@RG`、`@PG` |
| sort by coordinate | BAM/CRAM | coordinate sorted | 更新 `@HD SO:coordinate` |
| mark duplicates | coordinate 或 queryname sorted BAM | duplicate flag | 通常设置 `0x400`，不一定删除记录 |
| fix mate | queryname sorted paired BAM | mate fields/tag 更新 | 维护 `MC/MQ/TLEN` 等 |
| index | coordinate sorted BAM/CRAM | `.bai/.csi/.crai` | 索引与数据必须同步 |
| view region | indexed BAM/CRAM | 子集记录 | 可能需要 `-h` 保留 header |

## 解析器实现建议

- 用 header reference dictionary 建立 `SN -> refID` 和 `refID -> SN` 双向映射。
- 先解析 `FLAG` 再解释 mate、strand、mapped/unmapped 相关字段。
- 用 CIGAR 计算 reference span，不要用 `SEQ.length` 替代。
- 对 unknown optional tag 做 round-trip preservation，避免破坏上游工具信息。
- 读 BAM/CRAM 时保留原始 header 的顺序和未识别 tag。
- 写 BAM/CRAM 前校验所有 `RNAME/RNEXT/RG/PG` 引用是否能在 header 找到。
- 对超大 contig 优先使用 CSI，避免 BAI 边界问题。

## 校验与交付清单

- `@SQ SN/LN/M5` 与实际参考一致。
- `@RG` 能区分样本、文库、平台单元；记录中的 `RG:Z` 都能在 header 找到。
- `@PG` 保留处理链，能追溯 aligner、sort、markdup、recalibration 等步骤。
- CIGAR 与 `SEQ/QUAL` 长度一致，clip 位置合法。
- unmapped、secondary、supplementary、duplicate、QC fail 的过滤策略已写清。
- coordinate-sorted BAM/CRAM 已生成对应索引，索引与数据文件来自同一版本。
- CRAM 交付包含参考获取方案，避免未来无法解码。

# HTS 文件格式中文手册

这是一份面向日常分析、软件开发和数据交付的 HTS 文件格式中文电子书，覆盖读段比对格式 SAM/BAM/CRAM，以及变异结果格式 VCF。内容以官方规范为主线，并把实际工作中容易忽略、但会影响兼容性和结果解释的细节单独拎出来。

## 适合谁阅读

- 需要检查、转换或修复 SAM/BAM/CRAM/VCF 文件的生信分析人员。
- 需要实现解析器、质控工具或数据接口的软件工程师。
- 需要理解上游工具输出差异、下游报错原因的数据交付人员。

## 推荐阅读顺序

1. 先读 [SAM/BAM/CRAM 总览与心智模型](sam-bam-cram.md)，建立 alignment 文件的基本结构。
2. 遇到 flag 字段时使用 [SAM flag 在线解释器](flag-explainer.md) 快速拆解含义。
3. 再读 [VCF 格式指南](vcf.md)，理解变异记录、样本列和 INFO/FORMAT 元数据。

!!! note "官方规范"
    HTS 格式规范由 GA4GH Large Scale Genomics work stream 维护。SAM/BAM、CRAM、VCF、BCF、Tabix、CSI 等规范入口见 [hts-specs](https://samtools.github.io/hts-specs/)。

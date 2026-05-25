# SAM flag 在线解释器

输入十进制或十六进制 SAM flag，页面会拆解每个 bit 的含义；也可以像 Picard Explain SAM Flags 一样勾选属性，反向计算对应的 FLAG 数值。

<div class="flag-tool" id="sam-flag-tool">
  <div class="flag-tool__panel">
    <label class="flag-tool__label" for="flag-input">SAM FLAG</label>
    <div class="flag-tool__row">
      <input id="flag-input" class="flag-tool__input" type="text" inputmode="text" value="99" aria-describedby="flag-help">
      <button id="flag-clear" class="flag-tool__button" type="button">清空</button>
    </div>
    <p id="flag-help" class="flag-tool__help">支持十进制如 <code>99</code>，或十六进制如 <code>0x63</code>。修改数值会同步下方勾选项。</p>
    <div id="flag-error" class="flag-tool__error" role="alert"></div>
    <div class="flag-tool__summary" id="flag-summary"></div>
  </div>
  <div class="flag-tool__panel">
    <h2 class="flag-tool__heading">按属性计算</h2>
    <p class="flag-tool__help">勾选希望设置的 bit，FLAG 会自动更新。</p>
    <div class="flag-tool__checks" id="flag-checks"></div>
  </div>
  <div class="flag-tool__panel flag-tool__panel--wide">
    <h2 class="flag-tool__heading">Summary</h2>
    <div class="flag-tool__explanation" id="flag-explanation"></div>
    <div class="flag-tool__bits" id="flag-bits"></div>
    <div class="flag-tool__warnings" id="flag-warnings"></div>
  </div>
</div>

## FLAG bit 对照表

| 十六进制 | 十进制 | 含义 |
| --- | ---: | --- |
| `0x1` | 1 | template 有多段，即 read paired |
| `0x2` | 2 | 每段按 aligner 标准正确比对 |
| `0x4` | 4 | 当前 segment unmapped |
| `0x8` | 8 | mate/next segment unmapped |
| `0x10` | 16 | 当前 segment 在 reverse strand |
| `0x20` | 32 | mate/next segment 在 reverse strand |
| `0x40` | 64 | first segment in template |
| `0x80` | 128 | last segment in template |
| `0x100` | 256 | secondary alignment |
| `0x200` | 512 | 未通过平台或供应商质量控制 |
| `0x400` | 1024 | PCR 或 optical duplicate |
| `0x800` | 2048 | supplementary alignment |

## 解释时的注意事项

- `properly paired` 的定义由 aligner 决定，不是格式本身给出的统一生物学判据。
- `first` 和 `last` 针对 template 中 segment 的顺序；在 paired-end 中通常对应 read1/read2，但不要把它们当作文件顺序。
- 对 unmapped read，strand、position、CIGAR 等字段可能只是占位或保留 mate 信息。
- secondary 与 supplementary 都可能让同一个 read 出现多条 alignment 记录，下游统计 reads 数时需要明确是否纳入。
- `-f` 表示必须设置的 bit，`-F` 表示必须排除的 bit。例如 `samtools view -f 0x2 -F 0x904` 常用于保留 proper pair，同时排除 unmapped、secondary 和 supplementary。

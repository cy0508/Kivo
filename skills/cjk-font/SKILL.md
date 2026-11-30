# 中文显示

matplotlib 默认字体不含中文，必须显式指定，否则显示为方块。

```python
import matplotlib.pyplot as plt
plt.rcParams["font.sans-serif"] = ["Microsoft YaHei", "SimHei", "Noto Sans CJK SC", "DejaVu Sans"]
plt.rcParams["axes.unicode_minus"] = False
```

Windows 优先 `Microsoft YaHei`；找不到就回退 `SimHei`。
若两者都不存在，把中文标签改为英文并在报告里说明。

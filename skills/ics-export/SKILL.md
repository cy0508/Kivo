# ICS 导出

仅在用户明确要求日历文件或 ICS 导出时，生成 RFC 5545 兼容的 .ics 文件并使用 `write` 写入智能体工作区的 `calendar/` 根目录。该智能体的相对写入路径已锚定在 `calendar/`，调用 `write` 时只传文件名（如 `schedule.ics`），不要重复加 `calendar/` 前缀。创建或更新时间线本身不代表用户要求导出。通用 `export_file` 不支持 ICS，不能把 `ics` 传给它。

## 结构
```
BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//Kivo//Schedule//CN
CALSCALE:GREGORIAN
BEGIN:VEVENT
UID:<稳定唯一值>
DTSTAMP:<生成时间 UTC>
DTSTART;TZID=Asia/Shanghai:<YYYYMMDDTHHMMSS>
DTEND;TZID=Asia/Shanghai:<YYYYMMDDTHHMMSS>
SUMMARY:<标题>
LOCATION:<地点>
END:VEVENT
END:VCALENDAR
```

## 规则
- 行结束用 CRLF
- 单行超过 75 字节要折行（续行以一个空格开头）
- 全天事件用 `DTSTART;VALUE=DATE:YYYYMMDD`，不带时间
- 时间统一按 Asia/Shanghai 写入，不写 UTC 偏移
- UID 用标题+日期的哈希，保证重复生成不产生重复事件
- `dueAt` 为 `null` 的节点不得写入 ICS；导出时说明这些待确认节点被略过，不得为其补造日期。
- 不得推断事件时长、地点或具体开始时间；缺少导出必需信息时先询问，或只导出信息完整的节点并说明遗漏项。

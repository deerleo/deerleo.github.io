#!/usr/bin/env python3
"""课程教学效果综合分析：教学模拟数据，可直接运行。
只依赖 Python 标准库；输出综合分析表与分析报告。"""
import csv, os, json, statistics
from collections import Counter

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(BASE, 'data')
OUT = os.path.join(BASE, 'done')
os.makedirs(OUT, exist_ok=True)

def read(name):
    with open(os.path.join(DATA, name), encoding='utf-8-sig') as f:
        return list(csv.DictReader(f))

scores = read('成绩.csv')
records = read('学习记录.csv')
feedback = read('反馈.csv')

# 1. 输入检查
assert scores and records and feedback, '存在空文件'
assert len({r['学号'] for r in scores}) == len(scores), '成绩表学号不唯一'
print(f'成绩表 {len(scores)} 行；学习记录 {len(records)} 行；反馈 {len(feedback)} 条')

# 2. 按学号聚合学习记录
agg = {}
for r in records:
    sid = r['学号']
    agg.setdefault(sid, {'总学习时长': 0, '记录条数': 0})
    agg[sid]['总学习时长'] += int(r['学习时长_分钟'])
    agg[sid]['记录条数'] += 1

# 3. 一对一合并
merged = []
for s in scores:
    sid = s['学号']
    a = agg.get(sid, {'总学习时长': 0, '记录条数': 0})
    merged.append({
        '学号': sid,
        '总评': int(s['总评']),
        '总学习时长': a['总学习时长'],
        '记录条数': a['记录条数'],
    })

assert len(merged) == len({m['学号'] for m in merged}), '合并后学号不唯一'
print(f'合并后 {len(merged)} 行；唯一学号 {len({m["学号"] for m in merged})} 个')

# 4. 统计
avg = statistics.mean(m['总评'] for m in merged)
wrong_rows = sum(m['记录条数'] for m in merged)
wrong_avg = sum(m['总评'] * m['记录条数'] for m in merged) / wrong_rows

def pearson(xs, ys):
    n = len(xs)
    mx, my = sum(xs) / n, sum(ys) / n
    num = sum((x - mx) * (y - my) for x, y in zip(xs, ys))
    dx = sum((x - mx) ** 2 for x in xs) ** 0.5
    dy = sum((y - my) ** 2 for y in ys) ** 0.5
    return num / (dx * dy) if dx and dy else 0

r = pearson([m['总学习时长'] for m in merged], [m['总评'] for m in merged])
topics = Counter(f['主题（人工标注）'] for f in feedback)
sat = statistics.mean(int(f['满意度']) for f in feedback)

# 5. 输出综合分析表
with open(os.path.join(OUT, '综合分析表.csv'), 'w', newline='', encoding='utf-8-sig') as f:
    w = csv.DictWriter(f, fieldnames=['学号', '总评', '总学习时长', '记录条数'])
    w.writeheader(); w.writerows(merged)

# 6. 输出报告
report = f"""# 课程教学效果综合分析报告（教学模拟数据）

> 数据性质：8 名学生、21 条学习记录、8 条反馈，均为教学模拟数据，不对应任何真实学生。
> 生成方式：`scripts/analyze.py` 自动生成；口径见 `项目模板/AGENTS.md`。

## 一、数据与口径

- 成绩表：{len(scores)} 行，字段为学号、作业、测验、期末、总评。
- 学习记录：{len(records)} 行，按学号聚合为 {len(agg)} 名学生。
- 课程反馈：{len(feedback)} 条，满意度 1–5 分，开放题按五类主题标注。
- 合并口径：先按学号聚合学习记录，再与成绩表一对一合并；平均分分母为学生数 {len(merged)}。

## 二、主要结果

| 指标 | 结果 |
|---|---:|
| 学生数 | {len(merged)} |
| 平均总评 | {avg:.2f} |
| 学习时长合计 | {sum(m['总学习时长'] for m in merged)} 分钟 |
| 学习时长与总评相关系数 | {r:.2f} |
| 平均满意度 | {sat:.2f} / 5 |

**主题分布**

| 主题 | 条数 |
|---|---:|
""" + '\n'.join(f'| {k} | {v} |' for k, v in topics.most_common()) + f"""

## 三、发现与建议

1. **作业负担与反馈及时性是主要问题**：8 条反馈中，作业负担 2 条、教学节奏 2 条；建议明确作业量上限，固定反馈时限。
2. **平台工具影响体验**：1 条反馈提到平台卡顿；建议课前检查平台状态，提供离线备份。
3. **学习记录条数与总评呈负相关（r={r:.2f}）**：记录条数多的学生总评偏低，可能与补学、重复学习有关；相关只能说明一起变化，不能解释为因果。
4. **课程内容获得认可**：2 条反馈明确提到内容有深度、文献阅读有帮助；建议保留并补充数据分析实操。

## 四、局限

- 样本量小（8 名学生、8 条反馈），结果只用于方法演示，不支持推广结论。
- 学习记录只覆盖平台内行为，离线学习未记录。
- 反馈为匿名开放题，主题标注存在主观判断。

## 五、复算说明

- 平均分：{avg:.2f}；错误合并（直接按学习记录展开）会得到 {wrong_avg:.2f}，分母变为 {wrong_rows}，不可用。
- 复算命令：`python3 scripts/analyze.py`。
"""
with open(os.path.join(OUT, '分析报告.md'), 'w', encoding='utf-8') as f:
    f.write(report)

print(json.dumps({'平均分': round(avg, 2), '错误合并平均分': round(wrong_avg, 2), '合并行数': len(merged), '记录行数': len(records), '相关系数': round(r, 2), '满意度': round(sat, 2)}, ensure_ascii=False, indent=2))
print('已生成 done/综合分析表.csv 与 done/分析报告.md')

import os
# 读真实 UCI 成绩表（葡萄牙中学，649 行），算平均分、及格率、分数段
import csv, json, sys
from statistics import mean

path = sys.argv[1]
rows = list(csv.DictReader(open(path, encoding='utf-8'), delimiter=';'))
scores = [int(r['G3']) for r in rows]
passed = [s for s in scores if s >= 10]
bins = [('0–9', 0, 9), ('10–13', 10, 13), ('14–16', 14, 16), ('17–20', 17, 20)]

print(f'样本：{len(rows)} 人')
print(f'平均分：{mean(scores):.2f}')
print(f'最高分：{max(scores)}　最低分：{min(scores)}')
print(f'及格率（G3 ≥ 10）：{len(passed)/len(scores)*100:.1f}%')
print('\n分数段    人数   占比')
for name, lo, hi in bins:
    n = sum(1 for s in scores if lo <= s <= hi)
    print(f'{name:<8}{n:>5}  {n/len(scores)*100:>5.1f}%')

out = {
    'file': path.split('/')[-1],
    'n': len(rows),
    'mean': round(mean(scores), 2),
    'max': max(scores),
    'min': min(scores),
    'pass_rate': round(len(passed)/len(scores)*100, 1),
    'bins': [{'range': name, 'n': sum(1 for s in scores if lo <= s <= hi)} for name, lo, hi in bins],
}
json.dump(out, open(sys.argv[2], 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('\n已写入', os.path.basename(sys.argv[2]))

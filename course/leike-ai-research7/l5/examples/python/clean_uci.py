import os
# 清洗真实成绩表：重复行、空值、异常值
import csv, sys, json
from collections import Counter

path = sys.argv[1]
rows = list(csv.DictReader(open(path, encoding='utf-8'), delimiter=';'))
headers = list(rows[0].keys())

def full_key(r): return tuple(r[h] for h in headers)
dups = [k for k, n in Counter(full_key(r) for r in rows).items() if n > 1]
missing = sum(1 for r in rows for h in headers if r[h].strip() == '')
outliers = []
for i, r in enumerate(rows):
    try:
        if int(r['G3']) < 0 or int(r['G3']) > 20: outliers.append((i, 'G3 越界'))
        if int(r['absences']) > 50: outliers.append((i, '缺勤 > 50'))
        if int(r['age']) > 22: outliers.append((i, '年龄 > 22'))
    except ValueError:
        outliers.append((i, '数值列不可解析'))

# 清洗规则：去重复行、去 G3 缺失/越界行
clean = []
seen = set()
for r in rows:
    k = full_key(r)
    if k in seen: continue
    seen.add(k)
    try:
        g3 = int(r['G3'])
    except ValueError:
        continue
    if not (0 <= g3 <= 20): continue
    if int(r['absences']) > 50: continue
    if int(r['age']) > 22: continue
    clean.append(r)

print(f'原始行数：{len(rows)}')
print(f'完全重复行：{len(dups)}')
print(f'空单元格：{missing}')
print(f'异常记录：{len(outliers)}（缺勤>50 / 年龄>22 / G3越界）')
print(f'清洗后行数：{len(clean)}（删除重复 {len(rows)-len(seen)} 行，删除异常 {len(seen)-len(clean)} 行）')
print('\n处理前 → 处理后')
print(f'  行数      {len(rows):>4} → {len(clean):>4}')
print(f'  平均缺勤  {sum(int(r["absences"]) for r in rows)/len(rows):>6.2f} → {sum(int(r["absences"]) for r in clean)/len(clean):>6.2f}')

with open(sys.argv[2], 'w', newline='', encoding='utf-8') as f:
    w = csv.DictWriter(f, fieldnames=headers, delimiter=';'); w.writeheader(); w.writerows(clean)
json.dump({'raw': len(rows), 'dups': len(dups), 'missing_cells': missing, 'outliers': len(outliers), 'clean': len(clean)},
          open(sys.argv[3], 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('\n已写出', os.path.basename(sys.argv[2]))

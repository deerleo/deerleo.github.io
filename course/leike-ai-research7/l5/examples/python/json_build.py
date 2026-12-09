import os
# 读典籍对照表切出的 JSON，做结构校验与统计
import json, sys
from collections import Counter

rows = json.load(open(sys.argv[1], encoding='utf-8'))
required = {'dynasty', 'event_id', 'title', 'book', 'volume', 'quote', 'file'}
bad = [i for i, r in enumerate(rows) if not required.issubset(r.keys())]
long_quotes = [r for r in rows if len(r['quote']) > 80]
dup = [k for k, n in Counter(r['event_id'] for r in rows).items() if n > 1]

print(f'记录数：{len(rows)}')
print(f'缺字段记录：{len(bad)}')
print(f'引文超过 80 字：{len(long_quotes)}')
print(f'重复事件 ID：{len(dup)}')
print('\n按书名统计：')
for k, v in Counter(r['book'] for r in rows).most_common():
    print(f'  {k}: {v} 条')
print('\n按朝代统计：')
for k, v in Counter(r['dynasty'] for r in rows).most_common():
    print(f'  {k}: {v} 条')
print('\n前 3 条：')
for r in rows[:3]:
    print(f'  [{r["book"]} 卷{r["volume"]}] {r["title"][:30]}')
    print(f'    {r["quote"][:48]}…')

ok = not bad and not long_quotes and not dup
print('\n结构校验：' + ('通过' if ok else '不通过'))
json.dump({'n': len(rows), 'books': dict(Counter(r['book'] for r in rows)),
           'dynasties': dict(Counter(r['dynasty'] for r in rows)), 'ok': ok},
          open(sys.argv[2], 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('已写入', os.path.basename(sys.argv[2]))

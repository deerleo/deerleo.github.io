import os
# 从真实论文 PDF 的前 3 页文本里抽字段，每条带 quote 和页码
import re, sys, json

pages = json.load(open(sys.argv[1], encoding='utf-8'))
flat = {p: re.sub(r'\s+', '', t) for p, t in pages.items()}

fields = []
def add(name, value, quote, page):
    fields.append({'field': name, 'value': value, 'quote': quote, 'page': int(page)})

def search(pattern, pages_to_try=None):
    for p in (pages_to_try or sorted(flat)):
        m = re.search(pattern, flat[p])
        if m: return m, p
    return None, None

# DOI
m, p = search(r'DOI:10\.\d{4,}/[A-Za-z0-9.\-]+', ['1'])
if m: add('DOI', m.group(0).split(':',1)[1], m.group(0), p)
# 标题 + 作者
m, p = search(r'在线教学人际互动的混合研究.{0,4}——上海高校教师的视角', ['1'])
if m:
    add('标题', m.group(0).replace('*',''), m.group(0), p)
    m2, _ = search(r'李琳琳', ['1'])
    if m2: add('作者', m2.group(0), m2.group(0), p)
# 单位
m, p = search(r'（华东师范大学[^）]*）', ['1'])
if m: add('单位', m.group(0).strip('（）'), m.group(0), p)
# 研究方法（在第 2 页）
m, p = search(r'因此本研究采用混合研究方法[^。]{0,30}', ['2','1','3'])
if m: add('研究方法', '混合研究（问卷 + 深度访谈）', m.group(0), p)
# 样本量
m, p = search(r'通过对(\d+)位高校教师的问卷调查和(\d+)位教师的深度访谈')
if m: add('样本量', f'{m.group(1)} 位教师问卷；{m.group(2)} 位教师访谈', m.group(0), p)
# 主要结论
m, p = search(r'超过半数的老师认为[^。]*。')
if m: add('主要结论', '超过半数教师认为在线互动频率和效果下降', m.group(0), p)

print(f'从真实 PDF 前 3 页抽到 {len(fields)} 个字段：')
for f in fields:
    print(f'  {f["field"]}：{f["value"]}（p.{f["page"]}）')
    print(f'    quote：{f["quote"][:56]}…')
json.dump(fields, open(sys.argv[2], 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('\n已写入', os.path.basename(sys.argv[2]))

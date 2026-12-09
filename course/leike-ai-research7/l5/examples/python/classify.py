import os
# 用关键词规则给真实 THUCNews 新闻标题分类，并对比真实标签
import sys, json, re
from collections import Counter, defaultdict

LABELS = {'3': '教育', '4': '科技', '5': '社会'}
RULES = {
    '教育': r'学校|学院|大学|高考|考研|学生|教师|课程|招生|培训|本科|四六级|考试|留学|教育|课堂',
    '科技': r'科技|技术|手机|互联网|网站|软件|芯片|智能|AI|数码|网络|电脑|应用|系统|机器人',
    '社会': r'老太|女童|男子|女子|记者|市民|警方|事故|救援|医院|社区|老人|孩子|地铁|公交|村民|家庭',
}
rows = []
for line in open(sys.argv[1], encoding='utf-8', errors='ignore'):
    parts = line.rstrip('\n').split('\t')
    if len(parts) >= 2 and parts[-1] in LABELS:
        rows.append((parts[0], LABELS[parts[-1]]))

def predict(text):
    hits = [(lab, re.search(pat, text)) for lab, pat in RULES.items()]
    hits = [(lab, m.start()) for lab, m in hits if m]
    if not hits:
        return '其他', ''
    # 取最早命中的规则；同位置按标签顺序
    lab, pos = sorted(hits, key=lambda x: (x[1], x[0]))[0]
    return lab, text[max(0,pos-4):pos+12]

preds = []
for text, true in rows:
    p, quote = predict(text)
    preds.append({'text': text, 'true': true, 'pred': p, 'quote': quote})

covered = [p for p in preds if p['pred'] != '其他']
acc = sum(1 for p in preds if p['true'] == p['pred']) / len(preds) * 100
acc_cov = sum(1 for p in covered if p['true'] == p['pred']) / len(covered) * 100 if covered else 0
print(f'样本：{len(preds)} 条（真实新闻标题）')
print(f'规则覆盖率：{len(covered)/len(preds)*100:.1f}%（命中关键词的条数）')
print(f'覆盖样本准确率：{acc_cov:.1f}%')
print(f'整体准确率（未覆盖计为错）：{acc:.1f}%')
print('\n类别      真实数   预测数   命中数   精确率   召回率')
for lab in LABELS.values():
    tp = sum(1 for p in preds if p['true'] == lab and p['pred'] == lab)
    pp = sum(1 for p in preds if p['pred'] == lab)
    tt = sum(1 for p in preds if p['true'] == lab)
    prec = tp/pp*100 if pp else 0
    rec = tp/tt*100 if tt else 0
    print(f'{lab:<8}{tt:>6}{pp:>9}{tp:>8}{prec:>8.1f}%{rec:>8.1f}%')

print('\n随机 5 条预测：')
for p in preds[:5]:
    print(f'  {p["true"]}→{p["pred"]}  {p["text"][:38]}')

json.dump({'n': len(preds), 'coverage': round(len(covered)/len(preds)*100,1), 'accuracy_covered': round(acc_cov,1), 'accuracy': round(acc,1), 'preds': preds[:200]},
          open(sys.argv[2], 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('\n已写入', os.path.basename(sys.argv[2]))

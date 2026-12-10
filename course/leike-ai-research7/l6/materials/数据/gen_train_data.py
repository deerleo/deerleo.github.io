#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""生成 1500 条教学模拟评论（含边界样本与少量标注噪声），用于训练与评测演示。"""
import csv, random
random.seed(20261207)
TOPICS = {
 '课堂应用': ['互动课件', '课堂投票', '投屏演示', '小组协作页面', '随堂练习', '实验数据展示'],
 '作业考核': ['在线作业', '批改量规', '提交系统', '实验报告', '阶段测验', '补交提醒'],
 '教师培训': ['工作坊', '提示词模板', '培训材料', '案例讲解', '动手环节', '回放视频'],
 '数据隐私': ['本地模型', '脱敏流程', '数据分级表', '日志同步', '校外访问', '评审材料'],
 '工具平台': ['客户端', '插件市场', '接口文档', '版本更新', '导出表格', '客服响应'],
}
POS = ['确实省了时间，课堂节奏也更顺', '学生反馈比之前积极，愿意主动用', '流程清楚，照着做就能上手', '把原来半小时的活压到几分钟', '讲解和演示对得上，后排也看得清', '数据和结论能对上，心里有底']
NEU = ['还在熟悉，暂时看不出明显变化', '功能能用，细节还要再调', '和原来的办法差不多，看后续版本', '先用一个班试点，再决定是否推广', '培训里提过，真正用起来还要练', '流程能走通，速度一般']
NEG = ['关键时刻掉链子，只能切回老办法', '步骤太多，一节课讲不完', '导出字段对不上，还得手工改', '学生信息还在表里，不敢直接上传', '客服拖了一周没解决，影响进度', '和学校现有系统不兼容，重复录入']
FILLER = ['这周第一次试用。', '教研组会上讨论过。', '同组老师也有类似反馈。', '目前只在一个班用。', '下周准备再试一次。', '已经记到教学日志里。']
MIX = [
 ('正向', '整体能用，但导出格式还要再调', '中性'),
 ('正向', '思路不错，执行细节打了折扣', '中性'),
 ('负向', '功能挺全，可惜关键时候连不上', '负向'),
 ('中性', '说不上好也说不上差，和预期差不多', '中性'),
 ('负向', '有亮点，但维护太频繁，影响上课', '负向'),
 ('正向', '比旧版顺手，个别按钮位置还没适应', '正向'),
]
rows=[]
for i in range(1500):
    topic = random.choice(list(TOPICS))
    sent = random.choices(['正向','中性','负向'], weights=[0.36,0.34,0.30])[0]
    obj = random.choice(TOPICS[topic])
    if random.random() < 0.22:
        core, frag, sent = random.choice(MIX)
        text = f"{obj}：{frag}，{random.choice(FILLER)}"
    else:
        core = random.choice({'正向':POS,'中性':NEU,'负向':NEG}[sent])
        text = f"{obj}{core}，{random.choice(FILLER)}"
    # 5% 标注噪声：模拟人工标注分歧
    label = sent
    if random.random() < 0.05:
        label = random.choice([s for s in ['正向','中性','负向'] if s != sent])
    rows.append({'id':f'G{i+1:04d}','topic':topic,'sentiment':label,'text':text})
random.shuffle(rows)
with open('训练数据-社交媒体-1500.csv','w',newline='',encoding='utf-8-sig') as f:
    w=csv.DictWriter(f,fieldnames=['id','topic','sentiment','text']);w.writeheader();w.writerows(rows)
print('written',len(rows),'unique',len({r['text'] for r in rows}))

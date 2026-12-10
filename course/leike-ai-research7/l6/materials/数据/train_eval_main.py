#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""主实验：三分类情感模型（TF-IDF + 逻辑回归），含验证集温度校准。

数据：训练数据-社交媒体-1500.csv（教学模拟，程序合成）
运行：/tmp/leike-env/bin/python train_eval_main.py
"""
import json, os, math
import numpy as np, pandas as pd
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import train_test_split
from sklearn.metrics import accuracy_score, f1_score, confusion_matrix, classification_report
import joblib

HERE=os.path.dirname(os.path.abspath(__file__)); OUT=os.path.join(HERE,'results'); os.makedirs(OUT,exist_ok=True)
df=pd.read_csv(os.path.join(HERE,'训练数据-社交媒体-1500.csv'))
df=df.drop_duplicates(subset=['text']).reset_index(drop=True)
labels=['正向','中性','负向']
Xtr,Xtmp,ytr,ytmp=train_test_split(df['text'],df['sentiment'],test_size=0.30,random_state=20261207,stratify=df['sentiment'])
Xval,Xte,yval,yte=train_test_split(Xtmp,ytmp,test_size=0.50,random_state=20261207,stratify=ytmp)
vec=TfidfVectorizer(analyzer='char',ngram_range=(1,4),min_df=2,max_features=60000,sublinear_tf=True)
Vtr=vec.fit_transform(Xtr); Vval=vec.transform(Xval); Vte=vec.transform(Xte)
clf=LogisticRegression(max_iter=2000,C=3.0,class_weight='balanced')
clf.fit(Vtr,ytr)
classes=list(clf.classes_)
def probs(V): return clf.predict_proba(V)
def nll(p,y):
    idx=[classes.index(v) for v in y]; return float(-np.mean(np.log(np.clip(p[np.arange(len(y)),idx],1e-9,1))))
pv=probs(Vval); pt=probs(Vte)
# 温度缩放：在验证集上网格搜索 T
best=None
for T in np.arange(0.5,3.01,0.05):
    q=np.exp(np.log(np.clip(pv,1e-9,1))/T); q=q/q.sum(axis=1,keepdims=True)
    v=nll(q,yval.values)
    if best is None or v<best[1]: best=(float(T),v)
T=best[0]
def temp(p,T):
    q=np.exp(np.log(np.clip(p,1e-9,1))/T); return q/q.sum(axis=1,keepdims=True)
pt_cal=temp(pt,T)
pred=np.array(classes)[pt.argmax(axis=1)]; pred_cal=np.array(classes)[pt_cal.argmax(axis=1)]
def calib_bins(p,y):
    conf=p.max(axis=1); predc=np.array(classes)[p.argmax(axis=1)]; out=[]
    for lo in np.arange(0.3,1.0,0.1):
        m=(conf>=lo)&(conf<lo+0.1)
        if m.sum(): out.append({'bin':[round(lo,1),round(min(1,lo+0.1),1)],'n':int(m.sum()),'confidence':round(float(conf[m].mean()),3),'accuracy':round(float((predc[m]==y.values[m]).mean()),3)})
    return out
def sweep(p,y):
    conf=p.max(axis=1); predc=np.array(classes)[p.argmax(axis=1)]; out=[]
    for t in np.arange(0.50,0.96,0.02):
        m=conf>=t
        out.append({'threshold':round(float(t),2),'coverage':round(float(m.mean()),3),
                    'auto_accuracy':round(float((predc[m]==y.values[m]).mean()),3) if m.sum() else None,
                    'review_share':round(float(1-m.mean()),3)})
    return out
cm=confusion_matrix(yte,pred,labels=labels).tolist()
rep=classification_report(yte,pred,labels=labels,output_dict=True,zero_division=0)
res={'data':'训练数据-社交媒体-1500.csv（教学模拟，程序合成）','unique_n':int(len(df)),
 'split':{'train':int(len(Xtr)),'validation':int(len(Xval)),'test':int(len(Xte))},
 'accuracy':round(float(accuracy_score(yte,pred)),4),'macro_f1':round(float(f1_score(yte,pred,average='macro')),4),
 'per_class':{k:{'precision':round(rep[k]['precision'],4),'recall':round(rep[k]['recall'],4),'f1':round(rep[k]['f1-score'],4),'support':int(rep[k]['support'])} for k in labels},
 'confusion':cm,'labels':labels,
 'temperature':T,'val_nll_before':round(best[1],4),
 'val_nll_after':round(float(nll(temp(pv,T),yval.values)),4),
 'test_nll_before':round(float(nll(pt,yte.values)),4),'test_nll_after':round(float(nll(pt_cal,yte.values)),4),
 'calibration_before':calib_bins(pt,yte),'calibration_after':calib_bins(pt_cal,yte),
 'threshold_sweep':sweep(pt_cal,yte),
 'mean_confidence_before':round(float(pt.max(axis=1).mean()),4),'mean_confidence_after':round(float(pt_cal.max(axis=1).mean()),4)}
pd.DataFrame({'text':Xte.values,'true':yte.values,'pred':pred,'confidence':np.round(pt.max(axis=1),4),'pred_cal':pred_cal,'confidence_cal':np.round(pt_cal.max(axis=1),4)}).to_csv(os.path.join(OUT,'predictions-main.csv'),index=False,encoding='utf-8-sig')
joblib.dump({'vectorizer':vec,'classifier':clf,'temperature':T,'labels':classes},os.path.join(OUT,'sentiment-model-main.joblib'))
json.dump(res,open(os.path.join(OUT,'metrics-main.json'),'w',encoding='utf-8'),ensure_ascii=False,indent=2)
print(json.dumps({k:res[k] for k in ['unique_n','split','accuracy','macro_f1','temperature','val_nll_before','val_nll_after','test_nll_before','test_nll_after','mean_confidence_before','mean_confidence_after']},ensure_ascii=False,indent=2))
print('per_class',json.dumps(res['per_class'],ensure_ascii=False))
print('cm',cm)

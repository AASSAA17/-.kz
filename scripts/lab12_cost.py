import json, math, pathlib, statistics, time
import tiktoken
from lab12_eval import baseline
ROOT=pathlib.Path(__file__).resolve().parents[1]
folder=ROOT/'docs/labs/lz12'; result=json.loads((folder/'eval-results.json').read_text('utf-8'))
encoding=tiktoken.encoding_for_model('gpt-4.1-mini')
inputs=[len(encoding.encode(result['prompt']+json.dumps({'brief':r['text']},ensure_ascii=False))) for r in result['rows']]
outputs=[len(encoding.encode(r.get('raw',''))) for r in result['rows']]
per_request=(statistics.mean(inputs)*0.4+statistics.mean(outputs)*1.6)/1000000
baseline_times=[]
for row in result['rows']:
    start=time.perf_counter(); value=baseline(row['text']); baseline_times.append(time.perf_counter()-start)
result['baselineMetrics']['medianSeconds']=statistics.median(baseline_times)
result['baselineMetrics']['timingNote']='Measured regex extraction in Python; excludes model time.'
(folder/'eval-results.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),'utf-8')
cost={'asOf':'2026-12-03','currency':'USD','commercialReference':'gpt-4.1-mini (official page marks deprecated; cost reference only, no production recommendation)','inputPerMillion':0.4,'outputPerMillion':1.6,'tokenizer':encoding.name,'tokenizerVersion':tiktoken.__version__,'meanInputTokens':statistics.mean(inputs),'meanOutputTokens':statistics.mean(outputs),'perRequest':per_request,'scenarios':[{'requests':n,'apiUSD':round(per_request*n,4)} for n in [1000,10000,100000]],'selfHosted':{'gpu':'RTX 4090 Secure Cloud, Runpod','hourlyUSD':0.89,'hoursMonth':730,'computeUSD':649.7,'breakEvenRequests':math.ceil(649.7/per_request)},'sources':['https://developers.openai.com/api/docs/models/gpt-4.1-mini','https://www.runpod.io/pricing'],'limitations':'Paper estimate. Token counts use real prompt+brief and real Qwen output retokenized for commercial reference; API framing, retries, taxes, exchange rate, operations, storage, uptime redundancy excluded. GPU throughput not benchmarked, so monetary crossing is not a capacity guarantee. Local Qwen execution used existing laptop; no API payment.'}
(folder/'costs.json').write_text(json.dumps(cost,ensure_ascii=False,indent=2),'utf-8')
print(json.dumps(cost,ensure_ascii=False,indent=2))

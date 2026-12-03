"""Interactive human timing. Records actual elapsed time; never invents a manual baseline."""
import datetime,json,pathlib,time
root=pathlib.Path(__file__).resolve().parents[1]
print('ЛЗ13. Сначала один участник готовит отчёт вручную по тем же фактам. Другой проверяет AI-черновик. Не включайте реальные контакты.')
reviewer=input('Кто проводит замер (Арсен / Адильжан): ').strip()
def measure(prompt):
 input(prompt+' Нажмите Enter перед началом.');start=time.perf_counter();input('Нажмите Enter после завершения.');return round(time.perf_counter()-start,2)
manual=measure('Подготовка вручную без AI')
verification=measure('Проверка и исправление AI-отчёта')
results=json.loads((root/'docs/labs/lz13/pm-results.json').read_text('utf-8'))
pipeline=sum(w['pipelineSeconds'] for w in results['windows'])
record={'at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'reviewer':reviewer,'manualSeconds':manual,'reviewAndCorrectionSeconds':verification,'pipelineSeconds':pipeline,'netSavingSeconds':round(manual-verification-pipeline,2),'method':'Interactive stopwatch; same fact set. Self-reported completion, not independent proof of task quality.'}
path=root/'docs/labs/lz13/human-timing.json';path.write_text(json.dumps(record,ensure_ascii=False,indent=2),'utf-8');print(json.dumps(record,ensure_ascii=False,indent=2))

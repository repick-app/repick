-- 기간별 AI 비용 상한(최근 기간의 모델 호출 비용 합)을 작업마다 확인한다.
create index ix_runs_started on analysis_runs (started_at);

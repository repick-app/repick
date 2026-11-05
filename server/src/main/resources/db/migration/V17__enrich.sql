-- 단서 보완과 사진 위치(#59): 항목 하나만 다시 알아보는 작업, 보완 사진 참조, 위치를 쓴 값 표시.

-- enrich_item 작업이 다시 알아볼 항목(소프트 참조 — 적용 직전 존재 확인)
alter table jobs add column item_id uuid;

-- 보완 사진이면 원래 항목. 원래 자료·항목이 지워져도 보완 사진은 별도 자료로 남는다.
alter table materials add column supplement_for_item_id uuid,
    add foreign key (account_id, supplement_for_item_id) references items (account_id, id)
        on delete set null (supplement_for_item_id);
create index ix_materials_supplement on materials (supplement_for_item_id) where supplement_for_item_id is not null;

-- 사진의 촬영 위치를 써서 낸 값('위치 근거' 배지)
alter table info_values add column location_based boolean not null default false;

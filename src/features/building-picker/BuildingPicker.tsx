// Барилга сонгох ба вэбээс шинээр үүсгэх (D136; хөгжүүлэгч: «шууд web дээрээсээ хийдэг болмоор байна»).
// Header-ийн барилгын нэр нь товч: дарахад dialog — жагсаалтаас өөр барилга нээх, эсвэл нэр + давхрын тоогоор шинэ
// барилга үүсгэх. Барилга солиход хуудас `?building=<id>` хаягаар дахин ачаалагдана (store/apiEndpoint.ts) — симуляци,
// шууд холболт бүгд шинэ барилгаар цэвэрхэн эхэлнэ.
import { Check, ChevronDown } from 'lucide-react';
import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react';

import { Button, Dialog } from '@/components/ui';
import {
  MAX_BUILDING_NAME_LENGTH,
  MAX_FLOOR_COUNT,
  MIN_FLOOR_COUNT,
} from '@/domain/config/building';
import { mn } from '@/domain/i18n/mn';
import { BUILDING_ID, buildingHref } from '@/store/apiEndpoint';
import { getBuildingConfig, useConfigGeneration } from '@/store/buildingConfig';
import { readEditorToken, writeEditorToken } from '@/store/editorToken';

import { BuildingApiError, createBuilding, fetchBuildings, type BuildingListItem } from './api';

import './BuildingPicker.css';

const t = mn.buildingPicker;

/** Шинэ барилгын анхдагч давхар — үзүүлэх сценари 12 давхарт тохирсон (§5.1) */
const DEFAULT_FLOOR_COUNT = 12;

/** HTTP статусыг хэрэглэгчийн мессеж болгоно */
export function createErrorMessage(error: unknown): string {
  if (!(error instanceof BuildingApiError)) return t.errors.network;
  switch (error.status) {
    case 400:
      return t.errors.invalid(MAX_BUILDING_NAME_LENGTH);
    case 401:
      return t.errors.unauthorized;
    case 403:
      return t.errors.disabled;
    default:
      return t.errors.generic;
  }
}

/** Хуудсыг өөр барилгаар дахин ачаална. Тестэд солигдоно. */
export const navigation = {
  open: (buildingId: number) => window.location.assign(buildingHref(buildingId)),
};

type ListState =
  { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; buildings: BuildingListItem[] };

export function BuildingPicker() {
  // Тохиргоо дахин ачаалагдахад (нэр өөрчлөгдсөн байж болно) шинэ нэрийг харуулна
  useConfigGeneration();
  const currentName = getBuildingConfig().building.name;
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<ListState>({ kind: 'loading' });
  const [name, setName] = useState('');
  const [floorCount, setFloorCount] = useState(String(DEFAULT_FLOOR_COUNT));
  const [token, setToken] = useState(readEditorToken);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const formId = useId();
  const nameId = useId();
  const floorsId = useId();
  const floorsHintId = useId();
  const tokenId = useId();
  const listTitleId = useId();

  // Явж буй жагсаалтын хүсэлт — dialog хаагдах эсвэл дахин ачаалахад цуцална
  const listRequest = useRef<AbortController | null>(null);

  const loadList = useCallback(() => {
    listRequest.current?.abort();
    const controller = new AbortController();
    listRequest.current = controller;
    setList({ kind: 'loading' });
    fetchBuildings(controller.signal)
      .then((buildings) => setList({ kind: 'ready', buildings }))
      .catch(() => {
        if (!controller.signal.aborted) setList({ kind: 'error' });
      });
  }, []);

  // Dialog нээх бүрд жагсаалтыг шинээр (өөр хөтчөөс нэмэгдсэн барилга ч харагдана)
  const openDialog = () => {
    setOpen(true);
    loadList();
  };

  const closeDialog = () => {
    listRequest.current?.abort();
    setOpen(false);
  };

  useEffect(() => () => listRequest.current?.abort(), []);

  const floors = Number(floorCount);
  const trimmed = name.trim();
  const valid =
    trimmed.length > 0 &&
    [...trimmed].length <= MAX_BUILDING_NAME_LENGTH &&
    Number.isInteger(floors) &&
    floors >= MIN_FLOOR_COUNT &&
    floors <= MAX_FLOOR_COUNT;

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    setError(null);
    try {
      const created = await createBuilding(token, { name: trimmed, floorCount: floors });
      navigation.open(created.id);
    } catch (caught) {
      setError(createErrorMessage(caught));
      setBusy(false);
    }
  };

  return (
    <>
      <button
        type="button"
        className="building-picker__trigger"
        aria-haspopup="dialog"
        aria-label={t.open(currentName)}
        title={currentName}
        onClick={openDialog}
      >
        <span className="building-picker__trigger-name">{currentName}</span>
        <ChevronDown className="building-picker__chevron" aria-hidden="true" focusable="false" />
      </button>

      <Dialog
        open={open}
        title={t.title}
        onClose={closeDialog}
        actions={
          <>
            <Button className="ui-button--secondary" onClick={closeDialog}>
              {t.close}
            </Button>
            <Button type="submit" form={formId} disabled={!valid || busy}>
              {busy ? t.creating : t.create}
            </Button>
          </>
        }
      >
        <section className="building-picker__section" aria-labelledby={listTitleId}>
          <h3 id={listTitleId} className="building-picker__heading">
            {t.listLabel}
          </h3>
          {list.kind === 'loading' && (
            <p className="building-picker__status" role="status">
              {t.loading}
            </p>
          )}
          {list.kind === 'error' && (
            <p className="building-picker__status building-picker__status--error" role="alert">
              {t.loadError}{' '}
              <Button className="ui-button--secondary" onClick={loadList}>
                {t.retry}
              </Button>
            </p>
          )}
          {list.kind === 'ready' && (
            <ul className="building-picker__list">
              {list.buildings.map((building) => {
                const isCurrent = building.id === BUILDING_ID;
                return (
                  <li
                    key={building.id}
                    className="building-picker__item"
                    aria-current={isCurrent ? 'true' : undefined}
                  >
                    <span className="building-picker__item-name">{building.name}</span>
                    <span className="building-picker__item-meta">
                      {t.floors(building.floorCount)}
                    </span>
                    {isCurrent ? (
                      <span className="building-picker__current">
                        <Check aria-hidden="true" focusable="false" />
                        {t.current}
                      </span>
                    ) : (
                      <Button
                        className="ui-button--secondary"
                        onClick={() => navigation.open(building.id)}
                        aria-label={`${t.switchTo}: ${building.name}`}
                      >
                        {t.switchTo}
                      </Button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <form
          id={formId}
          className="building-picker__section building-picker__form"
          aria-labelledby={`${formId}-title`}
          onSubmit={(event) => void onSubmit(event)}
        >
          <h3 id={`${formId}-title`} className="building-picker__heading">
            {t.createTitle}
          </h3>
          <div className="building-picker__field building-picker__field--wide">
            <label htmlFor={nameId}>{t.nameLabel}</label>
            <input
              id={nameId}
              className="building-picker__input"
              data-autofocus
              type="text"
              autoComplete="off"
              required
              maxLength={MAX_BUILDING_NAME_LENGTH}
              placeholder={t.namePlaceholder}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </div>
          <div className="building-picker__field">
            <label htmlFor={floorsId}>{t.floorCountLabel}</label>
            <input
              id={floorsId}
              className="building-picker__input building-picker__input--number"
              type="number"
              inputMode="numeric"
              required
              min={MIN_FLOOR_COUNT}
              max={MAX_FLOOR_COUNT}
              step={1}
              aria-describedby={floorsHintId}
              value={floorCount}
              onChange={(event) => setFloorCount(event.target.value)}
            />
          </div>
          <div className="building-picker__field">
            <label htmlFor={tokenId} title={t.tokenHint}>
              {t.tokenLabel}
            </label>
            <input
              id={tokenId}
              className="building-picker__input"
              type="password"
              autoComplete="off"
              title={t.tokenHint}
              value={token}
              onChange={(event) => {
                setToken(event.target.value);
                writeEditorToken(event.target.value);
              }}
            />
          </div>
          <p id={floorsHintId} className="building-picker__hint">
            {t.floorCountHint(MIN_FLOOR_COUNT, MAX_FLOOR_COUNT)}
          </p>
          {error !== null && (
            <p className="building-picker__status building-picker__status--error" role="alert">
              {error}
            </p>
          )}
        </form>
      </Dialog>
    </>
  );
}

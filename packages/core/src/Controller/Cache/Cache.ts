import {
  CacheDescriptor,
  CacheDescriptorInternal,
  NsFallback,
  TranslationValue,
  TreeTranslationsData,
  BackendGetRecordInternal,
  RecordFetchError,
  LoadOptions,
  CacheInternalRecord,
  TranslationsFlat,
} from '../../types';
import { getFallbackArray, isPromise, unique } from '../../helpers';
import { TolgeeStaticData, TolgeeStaticDataProp } from '../State/initState';
import { ValueObserverInstance } from '../ValueObserver';

import { decodeCacheKey, encodeCacheKey, flattenTranslations } from './helpers';
import { EventsInstance } from '../Events/Events';

type CacheAsyncRequest = {
  promise: Promise<TreeTranslationsData | undefined>;
  users: number;
  settled: boolean;
  failed: boolean;
};

type CacheAsyncRequests = Map<string, CacheAsyncRequest>;

type PendingRecord = CacheDescriptorInternal & {
  cacheKey: string;
  request?: CacheAsyncRequest;
  data?: TranslationsFlat;
};

type CacheRecord = {
  version: number;
  data: TranslationsFlat;
};

type StateCache = Map<string, CacheRecord>;

export function Cache(
  events: EventsInstance,
  backendGetRecord: BackendGetRecordInternal,
  backendGetDevRecord: BackendGetRecordInternal,
  withDefaultNs: (descriptor: CacheDescriptor) => CacheDescriptorInternal,
  isInitialLoading: () => boolean,
  fetchingObserver: ValueObserverInstance<boolean>,
  loadingObserver: ValueObserverInstance<boolean>
) {
  const asyncRequests: CacheAsyncRequests = new Map();
  const cache: StateCache = new Map();
  let staticData: NonNullable<TolgeeStaticData> = {};
  let version = 0;

  function addRecordInternal(
    descriptor: CacheDescriptorInternal,
    data: TranslationsFlat,
    recordVersion: number
  ) {
    const cacheKey = encodeCacheKey(descriptor);
    cache.set(cacheKey, {
      data: flattenTranslations(data),
      version: recordVersion,
    });
    events.onCacheChange.emit(decodeCacheKey(cacheKey));
  }

  /**
   * Fetches production data
   */
  async function fetchProd(keyObject: CacheDescriptorInternal) {
    function throwRecordFetchError(e: any): never {
      throw new RecordFetchError(keyObject, e);
    }

    const dataFromBackend = backendGetRecord(keyObject);
    if (isPromise(dataFromBackend)) {
      const result = await dataFromBackend.catch(throwRecordFetchError);
      if (result !== undefined) {
        return result;
      }
    }

    const staticDataValue = staticData[encodeCacheKey(keyObject)];
    if (typeof staticDataValue === 'function') {
      try {
        return await staticDataValue();
      } catch (e) {
        throwRecordFetchError(e);
      }
    } else {
      return staticDataValue;
    }
  }

  async function fetchData(keyObject: CacheDescriptorInternal, isDev: boolean) {
    let result = undefined as TreeTranslationsData | undefined;

    if (isDev) {
      try {
        result = await backendGetDevRecord(keyObject);
      } catch (e) {
        const error = new RecordFetchError(keyObject, e, true);
        events.onError.emit(error);
        // eslint-disable-next-line no-console
        console.warn(error);
      }
    }

    if (!result) {
      result = await fetchProd(keyObject);
    }

    return result;
  }

  function notifyObservers() {
    try {
      fetchingObserver.notify();
    } finally {
      loadingObserver.notify();
    }
  }

  function isCurrentRequest(cacheKey: string, request: CacheAsyncRequest) {
    return asyncRequests.get(cacheKey) === request;
  }

  function deleteRequestIfIdle(cacheKey: string, request: CacheAsyncRequest) {
    if (
      request.settled &&
      !request.users &&
      isCurrentRequest(cacheKey, request)
    ) {
      return asyncRequests.delete(cacheKey);
    }
    return false;
  }

  function startRequest(
    keyObject: CacheDescriptorInternal,
    cacheKey: string,
    isDev: boolean
  ) {
    const request = {
      users: 0,
      settled: false,
      failed: false,
    } as CacheAsyncRequest;
    request.promise = fetchData(keyObject, isDev)
      .catch((error) => {
        request.failed = true;
        if (error instanceof RecordFetchError) {
          events.onError.emit(error);
          // eslint-disable-next-line no-console
          console.error(error);
        }
        throw error;
      })
      .finally(() => {
        request.settled = true;
        if (deleteRequestIfIdle(cacheKey, request)) {
          try {
            notifyObservers();
          } catch (error) {
            // eslint-disable-next-line no-console
            console.error(error);
          }
        }
      });
    asyncRequests.set(cacheKey, request);
    return request;
  }

  function releaseRequests(records: PendingRecord[]) {
    records.forEach(({ request, cacheKey }) => {
      if (request) {
        request.users -= 1;
        deleteRequestIfIdle(cacheKey, request);
      }
    });
  }

  const self = Object.freeze({
    addStaticData(data: TolgeeStaticDataProp | undefined) {
      if (Array.isArray(data)) {
        for (const record of data) {
          const key = encodeCacheKey(record);
          const existing = cache.get(key);
          if (!existing || existing.version === 0) {
            addRecordInternal(record, flattenTranslations(record.data), 0);
          }
        }
      } else if (data) {
        staticData = { ...staticData, ...data };
        Object.entries(data).forEach(([key, value]) => {
          if (typeof value !== 'function') {
            const descriptor = decodeCacheKey(key);
            const existing = cache.get(key);
            if (!existing || existing.version === 0) {
              addRecordInternal(descriptor, flattenTranslations(value), 0);
            }
          }
        });
      }
    },

    invalidate() {
      asyncRequests.clear();
      version += 1;
    },

    addRecord(descriptor: CacheDescriptorInternal, data: TreeTranslationsData) {
      addRecordInternal(descriptor, flattenTranslations(data), version);
    },

    exists(descriptor: CacheDescriptorInternal, strict = false) {
      const record = cache.get(encodeCacheKey(descriptor));
      if (record && strict) {
        return record.version === version;
      }
      return Boolean(record);
    },

    getRecord(descriptor: CacheDescriptor): CacheInternalRecord | undefined {
      const descriptorWithNs = withDefaultNs(descriptor);
      const cacheKey = encodeCacheKey(descriptorWithNs);
      const cacheRecord = cache.get(cacheKey);
      if (!cacheRecord) {
        return undefined;
      }
      return {
        ...descriptorWithNs,
        cacheKey,
        data: cacheRecord.data,
      };
    },

    getAllRecords() {
      const entries = Array.from(cache.entries());
      return entries.map(([key]) => self.getRecord(decodeCacheKey(key)));
    },

    getTranslation(descriptor: CacheDescriptorInternal, key: string) {
      return cache.get(encodeCacheKey(descriptor))?.data[key];
    },

    getTranslationNs(namespaces: string[], languages: string[], key: string) {
      for (const namespace of namespaces) {
        for (const language of languages) {
          const value = cache.get(encodeCacheKey({ language, namespace }))
            ?.data[key];
          if (value !== undefined && value !== null) {
            return [namespace];
          }
        }
      }
      return unique(namespaces);
    },

    getTranslationFallback(
      namespaces: string[],
      languages: string[],
      key: string
    ) {
      for (const namespace of namespaces) {
        for (const language of languages) {
          const value = cache.get(encodeCacheKey({ language, namespace }))
            ?.data[key];
          if (value !== undefined && value !== null) {
            return value;
          }
        }
      }
      return undefined;
    },

    changeTranslation(
      descriptor: CacheDescriptorInternal,
      key: string,
      value: TranslationValue
    ) {
      const record = cache.get(encodeCacheKey(descriptor))?.data;
      if (record) {
        record[key] = value;
        events.onCacheChange.emit({ ...descriptor, key });
      }
    },

    isFetching(ns?: NsFallback) {
      if (isInitialLoading()) {
        return true;
      }

      if (ns === undefined) {
        return asyncRequests.size > 0;
      }
      const namespaces = getFallbackArray(ns);
      return Boolean(
        Array.from(asyncRequests.keys()).find((key) =>
          namespaces.includes(decodeCacheKey(key).namespace)
        )
      );
    },

    isLoading(language: string, ns?: NsFallback) {
      const namespaces = getFallbackArray(ns);

      if (isInitialLoading()) {
        return true;
      }

      const pendingCacheKeys = Array.from(asyncRequests.keys());

      return Boolean(
        pendingCacheKeys.find((key) => {
          const descriptor = decodeCacheKey(key);
          return (
            (!namespaces.length || namespaces.includes(descriptor.namespace)) &&
            !self.exists({
              namespace: descriptor.namespace,
              language: language,
            })
          );
        })
      );
    },

    async loadRecords(
      descriptors: CacheDescriptor[],
      options?: LoadOptions
    ): Promise<CacheInternalRecord[]> {
      const records: PendingRecord[] = [];
      const promisesToWait: Promise<TreeTranslationsData | undefined>[] = [];

      try {
        descriptors.forEach((descriptor) => {
          const keyObject = withDefaultNs(descriptor);
          const cacheKey = encodeCacheKey(keyObject);
          if (options?.useCache && self.exists(keyObject, true)) {
            records.push({
              ...keyObject,
              cacheKey,
              data: self.getRecord(keyObject)!.data,
            });
            return;
          }

          let request = asyncRequests.get(cacheKey);
          if (!request || request.failed) {
            request = startRequest(keyObject, cacheKey, !options?.noDev);
          }
          request.users += 1;
          records.push({ ...keyObject, request, cacheKey });
          promisesToWait.push(request.promise);
        });
        notifyObservers();

        const fetchedData = await Promise.all(promisesToWait);

        records.forEach((record) => {
          if (record.request) {
            record.data = flattenTranslations(fetchedData.shift() ?? {});
            if (isCurrentRequest(record.cacheKey, record.request)) {
              asyncRequests.delete(record.cacheKey);
              self.addRecord(record, record.data);
            }
          }
        });

        return records.map((record) => ({
          language: record.language,
          namespace: record.namespace,
          data: record.data ?? {},
          cacheKey: record.cacheKey,
        }));
      } catch (error) {
        promisesToWait.forEach((promise) => promise.catch(() => {}));
        throw error;
      } finally {
        releaseRequests(records);
        notifyObservers();
      }
    },
  });

  return self;
}

export type CacheInstance = ReturnType<typeof Cache>;

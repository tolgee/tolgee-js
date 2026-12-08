import { TolgeePlugin } from '../types';

export const resolvablePromise = <T = any>() => {
  let resolve: (value: T) => void;
  let reject: (reason: Error) => void;
  const promise = new Promise<T>((innerResolve, innerReject) => {
    resolve = innerResolve;
    reject = innerReject;
  });
  return [promise, resolve!, reject!] as const;
};

export const flushPromises = () =>
  new Promise<void>((done) => setTimeout(done, 0));

export const DevToolsPlugin =
  (suffix = ''): TolgeePlugin =>
  (tolgee, tools) => {
    tolgee.updateOptions({ apiKey: 'test', apiUrl: 'test' });
    tools.setDevBackend({
      getRecord({ language, namespace }) {
        return Promise.resolve({
          test: { sub: `${language}.${namespace || 'default'}${suffix}` },
        });
      },
    });
    return tolgee;
  };

export const BackendPlugin =
  (suffix = ''): TolgeePlugin =>
  (tolgee, tools) => {
    tools.addBackend({
      getRecord({ language, namespace }) {
        return Promise.resolve({
          test: { sub: `${language}.${namespace || 'default'}${suffix}` },
        });
      },
    });
    return tolgee;
  };

export const DevToolsThrow = (): TolgeePlugin => (tolgee, tools) => {
  tolgee.updateOptions({ apiKey: 'test', apiUrl: 'test' });
  tools.setDevBackend({
    getRecord() {
      return Promise.reject();
    },
  });
  return tolgee;
};

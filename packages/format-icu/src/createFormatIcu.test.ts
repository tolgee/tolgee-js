jest.autoMockOff();
import { createFormatIcu } from './createFormatIcu';

describe('format icu', () => {
  it('formats simple string', () => {
    const formatter = createFormatIcu();
    const result = formatter.format({
      translation: 'result is {number, number}',
      params: { number: 42000 },
      language: 'en',
    });
    expect(result).toEqual('result is 42,000');
  });

  it('fixes invalid language', () => {
    const formatter = createFormatIcu() as any;
    expect(formatter.getLanguage('en_GB')).toEqual('en-GB');
    expect(formatter.getLanguage('en_GB-nonsenceeeee')).toEqual('en-GB');
    expect(formatter.getLanguage('cs CZ')).toEqual('cs-CZ');
    expect(formatter.getLanguage('')).toEqual('en');
    expect(formatter.getLanguage('123')).toEqual('en');
  });

  it('preserves numeric BCP 47 subtags', () => {
    const formatter = createFormatIcu() as any;
    expect(formatter.getLanguage('es-419')).toEqual('es-419');
    expect(formatter.getLanguage('es_419')).toEqual('es-419');
    expect(formatter.getLanguage('en-001')).toEqual('en-001');
    expect(
      formatter.format({
        translation: '{number, number}',
        params: { number: 1234.56 },
        language: 'es-419',
      })
    ).toEqual('1,234.56');
  });
});

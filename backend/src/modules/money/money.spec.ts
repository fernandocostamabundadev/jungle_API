import { InvalidMoneyError, Money } from './money';

describe('Money', () => {
  it('adds decimal values exactly', () => {
    const result = new Money('0.1').add(new Money('0.2'));

    expect(result.toString()).toBe('0.30');
    expect(result.equals(new Money('0.3'))).toBe(true);
  });

  it('returns the correct value when subtracting', () => {
    expect(new Money('10.00').subtract(new Money('3.25')).toString()).toBe(
      '6.75',
    );
  });

  it('rejects invalid values with InvalidMoneyError', () => {
    const invalidValues = [
      '',
      '   ',
      'NaN',
      'Infinity',
      '-Infinity',
      '1e3',
      '0.001',
      '1.000',
    ];

    for (const value of invalidValues) {
      expect(() => new Money(value)).toThrow(InvalidMoneyError);
    }
  });
});

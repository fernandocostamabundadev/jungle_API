import Decimal from 'decimal.js';

const MONEY_REGEX = /^[+-]?\d*\.?\d+$/;

export class InvalidMoneyError extends Error {
  constructor() {
    super('Money amount must be a decimal string with at most two decimal places.');
    this.name = 'InvalidMoneyError';
  }
}

// Decimal evita erros de arredondamento nos cálculos com dinheiro.
export class Money {
  private readonly amount: string;

  constructor(amount: string) {
    // Rejeito formatos inválidos antes de criar o Decimal.
    if (typeof amount !== 'string' || !MONEY_REGEX.test(amount)) {
      throw new InvalidMoneyError();
    }

    const decimalPart = amount.split('.')[1] ?? '';
    // O limite mantém o valor compatível com as duas casas do banco.
    if (decimalPart.length > 2) {
      throw new InvalidMoneyError();
    }

    // Duas casas deixam a representação igual em toda a aplicação.
    this.amount = new Decimal(amount).toFixed(2);
  }

  add(other: Money): Money {
    return new Money(new Decimal(this.amount).plus(other.amount).toFixed(2));
  }

  subtract(other: Money): Money {
    return new Money(new Decimal(this.amount).minus(other.amount).toFixed(2));
  }

  equals(other: Money): boolean {
    return new Decimal(this.amount).equals(other.amount);
  }

  isNegative(): boolean {
    return new Decimal(this.amount).lessThan('0');
  }

  toString(): string {
    return this.amount;
  }

  toJSON(): string {
    return this.amount;
  }
}

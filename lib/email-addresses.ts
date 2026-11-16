export function emailAddresses(value: string) {
  return [
    ...new Set(
      value
        .split(",")
        .map((address) => address.trim().toLowerCase())
        .filter(Boolean),
    ),
  ];
}

export function validEmailAddresses(value: string) {
  const addresses = emailAddresses(value);
  return (
    addresses.length > 0 &&
    addresses.every((address) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address))
  );
}

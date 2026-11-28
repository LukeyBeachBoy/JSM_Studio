// Exercise the same enter / adjust / finish sequence as the keyboard and pad.
async function adjustField(row, key, count = 1) {
  await row.press('Enter')
  for (let i = 0; i < count; i++) await row.press(key)
  await row.press('Escape')
}

module.exports = { adjustField }

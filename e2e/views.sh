#!/bin/zsh
# Screenshots of the main screens at every size: zsh e2e/views.sh
cd "${0:a:h}/.."; i=0
for v in "mac dark" "mac light" "small light" "land dark" "max light"; do set -- ${=v}; i=$((i+1)); n=$1-$2
PORT=$((8850+i)) node e2e/look2.mjs $1 $2 $n-today "/" "" $n-week "/?go=calendar" "" $n-agenda "/?go=calendar" "button:text-is('Agenda')" $n-task "/?open=dentist" "" $n-event "/" "button[aria-label='Quick Add']" $n-money "/?go=money" "" $n-tasks "/?go=tasks" "" &
done; wait

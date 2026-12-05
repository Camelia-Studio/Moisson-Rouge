(function () {

    angular.module('app', ['angular-locker']);

    AppCtrl.$inject = ['$http', '$timeout', 'locker'];
    function AppCtrl($http, $timeout, locker) {
        var vm = this;

        vm.simultaneous = locker.get('simultaneous', 1);
        vm.query = '';
        vm.copied = false;
        vm.sorting = locker.get('sorting', 0);
        vm.saveData = locker.get('save');
        vm.displayOwnedMonsters = locker.get('displayOwnedMonsters', true);
        vm.displayFinishedZones = locker.get('displayFinishedZones', true);
        vm.displayFinishedSteps = locker.get('displayFinishedSteps', true);

        vm.isOwned = function(monster) {
             if (!monster) return false;
             return monster.owned >= vm.simultaneous;
        };

        vm.saveMonster = function(monster, val) {
            vm.saveData = locker.get('save', []);
            if (vm.saveData.find(savedMonster => savedMonster[0] === monster.id)) {
                vm.saveData[vm.saveData.findIndex(savedMonster => savedMonster[0] === monster.id)][1] = monster.owned;
            } else {
                vm.saveData.push([monster.id, monster.owned]);
            }

            locker.put('save', vm.saveData);
        };

        vm.increase = function(monster) {
            monster.owned++;
            vm.saveMonster(monster);
        };

        vm.decrease = function(monster) {
            if(monster.owned > 0) {
                monster.owned--;
            }
            vm.saveMonster(monster);
        };

        vm.saveSimultaneous = function () {
            if (!vm.simultaneous || vm.simultaneous < 1) return;
            locker.put('simultaneous', vm.simultaneous);
        };

        vm.changeSimultaneous = function (delta) {
            vm.simultaneous = Math.max(1, (+vm.simultaneous || 1) + delta);
            vm.saveSimultaneous();
        };

        // Recherche par nom, insensible à la casse et aux accents.
        function normalize(text) {
            return String(text || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
        }

        vm.matches = function (monster) {
            if (!vm.query) return true;
            return normalize(monster.name).indexOf(normalize(vm.query)) >= 0;
        };

        vm.openDialog = function (id) {
            var dialog = document.getElementById(id);
            if (dialog && !dialog.open) dialog.showModal();
        };

        vm.closeDialog = function (event) {
            var dialog = event.currentTarget.closest('dialog');
            if (dialog && dialog.open) dialog.close();
        };

        vm.copySave = function () {
            var input = document.getElementById('inputSave');
            var done = function () {
                vm.copied = true;
                $timeout(function () { vm.copied = false; }, 1500);
            };

            if (navigator.clipboard) {
                navigator.clipboard.writeText(input.value).then(function () { $timeout(done); });
            } else {
                input.select();
                document.execCommand('copy');
                done();
            }
        };

        // Un clic sur le fond assombri ferme le dialogue.
        Array.prototype.forEach.call(document.querySelectorAll('dialog'), function (dialog) {
            dialog.addEventListener('click', function (event) {
                if (event.target === dialog) dialog.close();
            });
        });

        vm.owned = function(type, zone, step) {
            if (!vm.monsters) return '?';

            return vm.monsters.reduce(function(total, monster) {
                if (
                    (type && monster.type !== type) ||
                    (zone && (monster.zones || []).indexOf(zone) < 0) ||
                    (step && monster.step !== +step)
                ) {
                    return total;
                }

                return total + Math.min(monster.owned, vm.simultaneous);
            }, 0);
        };

        vm.ownedPercentage = function(type, zone, step) {
            const total = vm.total(type, zone, step);
            if (typeof total !== 'number' || total === 0) return 0;
            return Math.ceil(vm.owned(type, zone, step) * 100 / total);
        };

         vm.total = function(type, zone, step) {
            if (!vm.monsters) {
                return '?';
            }

            let base = vm.monsters.filter(function(monster) {
                if (type && monster.type !== type) return false;
                if (zone && !(monster.zones || []).includes(zone)) return false;
                if (step && monster.step !== +step) return false;
                return true;
            });

            return base.length * vm.simultaneous;
        };


        vm.load = function() {
            locker.put('save', vm.loadData.match(/\d+,\d+/gm).map(function(id) {
                return [+id.split(',')[0],+id.split(',')[1]];
            }));

            vm.saveData = locker.get('save');
        };

        vm.toggleZone = function(zone) {
            var newVal = true;

            if (vm.owned(false, zone) == vm.total(false, zone)) {
                newVal = false;
            }

            vm.monsters.map(function(monster) {
                if ((monster.zones || []).indexOf(zone) >= 0) {
                    monster.owned = newVal ? vm.simultaneous : 0;
                    vm.saveMonster(monster);
                }
            });
        };

        vm.toggleStep = function(step) {
            var newVal = vm.simultaneous;

            if (vm.owned(false, false, step) == vm.total(false, false, step)) {
                newVal = 0;
            }

            vm.monsters.map(function(monster) {
                if (monster.step == step) {
                    monster.owned = newVal;
                    vm.saveMonster(monster);
                }
            });
        };

        vm.completedSteps = function() {
            if (!vm.monsters) {
                return '??';
            }

            return vm.monsters.map(function(monster) {
                return monster.step;
            }).sort().filter(function(step, index, steps) {
                return index == steps.indexOf(step);
            }).filter(function(step) {
                return vm.ownedPercentage(false, false, step) == 100;
            }).length;
        };

        vm.totalSteps = function() {
            if (!vm.steps) return '??';
            return Object.keys(vm.steps).filter(function(step) { return +step > 0; }).length;
        };

        vm.completedStepsPercentage = function() {
            var total = vm.totalSteps();
            if (typeof total !== 'number' || total === 0) return 0;
            return Math.ceil(vm.completedSteps() * 100 / total);
        };

        vm.chooseSorting = function(sorting) {
            vm.sorting = sorting;

            locker.put('sorting', sorting);
        };


        vm.toggleOwnedMonsters = function() {
            locker.put('displayOwnedMonsters', vm.displayOwnedMonsters);
        }

        vm.toggleFinishedZones = function() {
            locker.put('displayFinishedZones', vm.displayFinishedZones);
        }

        vm.toggleFinishedSteps = function() {
            locker.put('displayFinishedSteps', vm.displayFinishedSteps);
        }

        vm.adjustedTotal = function() {
            if (!vm.monsters) return '?';
            return vm.monsters.length * vm.simultaneous;
        };

        vm.monsterStatus = function(monster) {
            if (monster.owned >= vm.simultaneous) return 'complete'; // vert
            if (monster.owned > 0) return 'partial'; // orange
            return 'none'; // rien
        };

        vm.stepIsEmptyOrComplete = function(step) {
            const monstersInStep = vm.steps[step] || [];
            const owned = monstersInStep.reduce((acc, monster) => acc + monster.owned, 0);

            return owned === 0 || vm.owned(false, false, step) === vm.total(false, false, step);
        };

        // CORRECTION : Détermination stricte et propre si une zone possède tous ses monstres au max
        vm.zoneIsComplete = function(zone) {
            if (!vm.zones[zone]) return false;
            return vm.zones[zone].every(function(monster) {
                return monster.owned >= vm.simultaneous;
            });
        };

        // CORRECTION : Détermination stricte et propre si une étape possède tous ses monstres au max
        vm.stepIsComplete = function(step) {
            if (!vm.steps[step]) return false;
            return vm.steps[step].every(function(monster) {
                return monster.owned >= vm.simultaneous;
            });
        };

        // NOUVELLE FONCTION UTILITAIRE POUR TON HTML
        // Retourne TRUE si la zone doit être visible à l'écran
        vm.shouldShowZone = function(zone) {
            if (!vm.displayFinishedZones && vm.zoneIsComplete(zone)) {
                return false;
            }
            return true;
        };

        vm.resetAll = function() {
            if (confirm('Dernière chance !')) {
                locker.clean();

                vm.sorting = 0;
                vm.saveData = null;
                vm.displayOwnedMonsters = true;
                vm.displayFinishedZones = true;
                vm.displayFinishedSteps = true;
                vm.zones = {};
                vm.steps = [];
                vm.monsters = [];

                document.getElementById('saveModal').close();
            }
        };

        $http.get('monsters.json').then(function(res) {
            vm.monsters = res.data.filter(monster => monster.type === 'boss' || monster.type === 'archi');
            
            vm.monsters.forEach(monster => {
                monster.owned = vm.saveData?.find(el => el[0] === monster.id) ? vm.saveData.find(el => el[0] === monster.id)[1] : 0
            })

            vm.zones = {};
            vm.steps = {};

            angular.forEach(vm.monsters, function(monster) {
                angular.forEach(monster.zones, function(zone) {
                    if (angular.isUndefined(vm.zones[zone])) {
                        vm.zones[zone] = [];
                    }

                    vm.zones[zone].push(monster);
                });

                if (angular.isUndefined(vm.steps[monster.step])) {
                    vm.steps[monster.step] = [];
                }

                vm.steps[monster.step].push(monster);
            });
        });
    }

    angular.module('app')
        .controller('AppCtrl', AppCtrl);

}());
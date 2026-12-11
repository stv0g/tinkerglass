/* SPDX-License-Identifier: AGPL-3.0-or-later */
#include <assert.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "../uisound.h"
#include "ui_internal.h"
#include "tgc.h"

static const char *heard[8];
static int nheard;

static int play(unsigned int id, const char *wav, bool sync, unsigned int count) {
    assert(id == 0 && !sync && count == 0);
    heard[nheard++] = wav;
    return 1;
}

int main(void) {
    char path[TGC_PATH_MAX];
    tgc_join(path, sizeof path, TG_PATH_RUN, TG_FILE_UI_SOUND_SOCKET);
    int server = ui_sound_open(path);
    assert(server >= 0);
    tg_ui ui = { .sound_fd = -1 };

    assert(tg_ui_key(&ui, -1) == TG_UI_UP);
    assert(ui_sound_poll(server, play) == 0 && nheard == 0);
    tg_ui_key_sounds(&ui);
    assert(tg_ui_key(&ui, -1) == TG_UI_DOWN);
    assert(ui_sound_poll(server, play) == 0 && nheard == 0);
    tg_ui_key_sound(&ui, TG_UI_DOWN);
    assert(tg_ui_key(&ui, -1) == TG_UI_UP);
    tg_ui_key_sound(&ui, TG_UI_UP);
    assert(tg_ui_key(&ui, -1) == TG_UI_LEFT);
    tg_ui_key_sound(&ui, TG_UI_LEFT);
    assert(tg_ui_key(&ui, -1) == TG_UI_RIGHT);
    tg_ui_key_sound(&ui, TG_UI_RIGHT);
    assert(tg_ui_key(&ui, -1) == TG_UI_OK);
    tg_ui_key_sound(&ui, TG_UI_OK);
    assert(tg_ui_key(&ui, -1) == TG_UI_BACK);
    tg_ui_key_sound(&ui, TG_UI_BACK);
    assert(tg_ui_key(&ui, -1) == TG_UI_EXIT);
    tg_ui_key_sound(&ui, TG_UI_EXIT);
    assert(ui_sound_poll(server, play) == 0);
    assert(nheard == 6);
    assert(!strcmp(heard[0], "2-ButtonAndSelectBox.wav"));
    assert(!strcmp(heard[1], "2-ButtonAndSelectBox.wav"));
    assert(!strcmp(heard[2], "2-ButtonAndSelectBox.wav"));
    assert(!strcmp(heard[3], "2-ButtonAndSelectBox.wav"));
    assert(!strcmp(heard[4], "2-ButtonAndSelectBox.wav"));
    assert(!strcmp(heard[5], "4-Back.wav"));

    struct sockaddr_un a = { .sun_family = AF_UNIX };
    assert(snprintf(a.sun_path, sizeof a.sun_path, "%s", path) < (int)sizeof a.sun_path);
    assert(sendto(ui.sound_fd, "x", 1, 0, (struct sockaddr *)&a, sizeof a) == 1);
    assert(sendto(ui.sound_fd, "mm", 2, 0, (struct sockaddr *)&a, sizeof a) == 2);
    assert(ui_sound_poll(server, play) == 2 && nheard == 6);
    close(server);
    assert(unlink(path) == 0);
    assert(tg_ui_key(&ui, -1) == TG_UI_UP);
    tg_ui_key_sound(&ui, TG_UI_UP);
    server = ui_sound_open(path);
    assert(server >= 0);
    assert(tg_ui_key(&ui, -1) == TG_UI_UP);
    tg_ui_key_sound(&ui, TG_UI_UP);
    assert(ui_sound_poll(server, play) == 0 && nheard == 7);
    assert(!strcmp(heard[6], "2-ButtonAndSelectBox.wav"));
    close(ui.sound_fd);
    close(server);
    server = ui_sound_open(path);
    assert(server >= 0);
    close(server);
    return 0;
}
